import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { claimNextJob, failJob, reclaimStaleJobs } from '../repositories/job.repository.js';
import { JOB_TYPE_EMBED_AND_MATCH, processSingleEmbedJob } from '../workers/embed-runner.js';

const DEFAULT_RUNNER_PATH = fileURLToPath(
  new URL('../workers/embed-runner.js', import.meta.url)
);

export function createJobWorker({
  prisma,
  env,
  matchingService = null,
  embeddingService = null,
  notificationService = null,
  runnerPath = DEFAULT_RUNNER_PATH,
  fetchFn = fetch,
} = {}) {
  let activeRunnerPromise = null;
  let pollTimer = null;
  let stopped = false;

  function handleChildMessage(msg) {
    if (msg?.type === 'NOTIFICATION_CREATED' && msg.userId && msg.notification) {
      notificationService?.pushToUser?.(msg.userId, msg.notification);
    }
  }

  function forkRunnerSubprocess() {
    return new Promise((resolve, reject) => {
      const child = fork(runnerPath, [], {
        execArgv: [`--max-old-space-size=${env?.SUBPROCESS_MAX_OLD_SPACE_MB ?? 256}`],
        env: {
          ...process.env,
          ...(env?.DATABASE_URL ? { DATABASE_URL: env.DATABASE_URL } : {}),
        },
        stdio: env?.NODE_ENV === 'test' ? 'pipe' : 'inherit',
      });

      child.on('message', handleChildMessage);
      child.on('error', reject);
      child.on('exit', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`embed-runner exited with code ${code}`));
        }
      });
    });
  }

  function runExclusive(fn) {
    const previous = activeRunnerPromise ?? Promise.resolve();
    const current = previous
      .catch(() => {})
      .then(() => fn());
    activeRunnerPromise = current.finally(() => {
      if (activeRunnerPromise === current) {
        activeRunnerPromise = null;
      }
    });
    return current;
  }

  function runIsolatedMlTask({ task, imageBuffer, mimeType }) {
    return runExclusive(
      () =>
        new Promise((resolve, reject) => {
          const child = fork(runnerPath, [], {
            execArgv: [`--max-old-space-size=${env?.SUBPROCESS_MAX_OLD_SPACE_MB ?? 256}`],
            env: {
              ...process.env,
              EMBED_TASK_MODE: 'oneshot',
              ...(env?.DATABASE_URL ? { DATABASE_URL: env.DATABASE_URL } : {}),
            },
            stdio: env?.NODE_ENV === 'test' ? 'pipe' : 'inherit',
          });

          let settled = false;
          let taskResult = null;
          let taskError = null;

          child.on('message', (msg) => {
            if (msg?.type === 'TASK_RESULT') {
              taskResult = msg.result;
            } else if (msg?.type === 'TASK_ERROR') {
              taskError = new Error(msg.error || 'Isolated ML task failed');
            } else {
              handleChildMessage(msg);
            }
          });

          child.on('error', (err) => {
            if (!settled) {
              settled = true;
              reject(err);
            }
          });

          child.on('exit', (code) => {
            if (settled) return;
            settled = true;
            if (taskError) {
              reject(taskError);
            } else if (code === 0 && taskResult !== null) {
              resolve(taskResult);
            } else {
              reject(new Error(`embed-runner oneshot exited with code ${code}`));
            }
          });

          child.send({
            task,
            imageBase64: Buffer.isBuffer(imageBuffer)
              ? imageBuffer.toString('base64')
              : '',
            mimeType: mimeType || 'image/jpeg',
          });
        })
    );
  }

  async function runInProcessBatch(maxJobs = 5) {
    let processed = 0;
    for (let i = 0; i < maxJobs; i += 1) {
      const job = await claimNextJob(prisma, [JOB_TYPE_EMBED_AND_MATCH]);
      if (!job) break;
      try {
        await processSingleEmbedJob({
          prisma,
          job,
          embeddingService,
          matchingService,
          fetchFn,
          env,
        });
        processed += 1;
      } catch (err) {
        const updated = await failJob(prisma, job.id, err);
        const itemId = job?.payload?.itemId;
        if (itemId) {
          await prisma.item
            .update({
              where: { id: itemId },
              data: {
                embeddingStatus: updated?.status === 'dead' ? 'failed' : 'pending',
                embeddingError: (err?.message || 'Embedding failed').slice(0, 500),
              },
            })
            .catch(() => {});
        }
      }
    }
    return processed;
  }

  function kick() {
    if (stopped) return Promise.resolve(null);

    if (activeRunnerPromise) {
      return activeRunnerPromise;
    }

    const run = (async () => {
      const pendingCount = await prisma.backgroundJob.count({
        where: {
          status: { in: ['pending', 'failed'] },
          runAfter: { lte: new Date() },
        },
      });

      if (pendingCount === 0) {
        return null;
      }

      if (embeddingService) {
        return runInProcessBatch(5);
      }
      return forkRunnerSubprocess();
    })().finally(() => {
      if (activeRunnerPromise === run) {
        activeRunnerPromise = null;
      }
    });

    activeRunnerPromise = run;
    return run;
  }

  async function drain() {
    while (!stopped) {
      if (activeRunnerPromise) {
        await activeRunnerPromise;
      }

      const nextReady = await prisma.backgroundJob.count({
        where: {
          status: { in: ['pending', 'failed'] },
          runAfter: { lte: new Date() },
        },
      });

      if (nextReady === 0) {
        break;
      }

      await kick();
    }
  }

  function start() {
    if (pollTimer) return;
    stopped = false;
    const intervalMs = env?.JOB_POLL_INTERVAL_MS ?? 3000;

    pollTimer = setInterval(async () => {
      if (stopped) return;
      try {
        await reclaimStaleJobs(prisma, 3);
        await kick();
      } catch (err) {
        if (env?.NODE_ENV !== 'test') {
          console.error('Job worker poll error:', err);
        }
      }
    }, intervalMs);

    if (typeof pollTimer.unref === 'function') {
      pollTimer.unref();
    }

    reclaimStaleJobs(prisma, 3)
      .then(() => kick())
      .catch(() => {});
  }

  async function stop() {
    stopped = true;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (activeRunnerPromise) {
      await activeRunnerPromise.catch(() => {});
    }
  }

  return {
    kick,
    drain,
    start,
    stop,
    runExclusive,
    runIsolatedMlTask,
  };
}
