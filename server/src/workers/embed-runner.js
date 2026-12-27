import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { resolveZoneId } from '../config/campusZones.js';
import { loadEnv } from '../config/env.js';
import { disconnectPrisma, prisma as defaultPrisma } from '../db/prisma.js';
import { updateItemEmbeddings } from '../repositories/item.repository.js';
import { claimNextJob, completeJob, failJob } from '../repositories/job.repository.js';
import { extractColorSignature } from '../services/color.service.js';
import { createEmailService } from '../services/email.service.js';
import {
  classifyImageCategories,
  createEmbeddingService,
} from '../services/embedding.service.js';
import { createMatchingService } from '../services/matching.service.js';

export const JOB_TYPE_EMBED_AND_MATCH = 'EMBED_AND_MATCH_ITEM';

async function fetchImageBufferWithTimeout(imageUrl, fetchFn, timeoutMs = 10000) {
  const response = await fetchFn(imageUrl, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`Image fetch failed with status ${response.status}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const contentType = response.headers?.get?.('content-type') || 'image/jpeg';
  return {
    buffer: Buffer.from(arrayBuffer),
    mimeType: contentType.split(';')[0].trim() || 'image/jpeg',
  };
}

export async function processSingleEmbedJob({
  prisma,
  job,
  embeddingService,
  matchingService,
  fetchFn = fetch,
  env,
}) {
  const itemId = job?.payload?.itemId;
  if (!itemId) {
    await completeJob(prisma, job.id);
    return { skipped: true };
  }

  const item = await prisma.item.findUnique({
    where: { id: itemId },
  });

  if (!item) {
    await completeJob(prisma, job.id);
    return { skipped: true };
  }

  await prisma.item.update({
    where: { id: item.id },
    data: { embeddingStatus: 'processing', embeddingError: null },
  });

  const text = `${item.title}. ${item.description}. Category: ${item.category}`;
  const textEmbedding = await embeddingService.embedText(text);

  let imageEmbedding = null;
  let colorSignature = null;

  if (item.imageUrl) {
    try {
      const { buffer, mimeType } = await fetchImageBufferWithTimeout(
        item.imageUrl,
        fetchFn,
        10000
      );
      [imageEmbedding, colorSignature] = await Promise.all([
        embeddingService.embedImageBuffer(buffer, mimeType),
        extractColorSignature(buffer).catch(() => []),
      ]);
    } catch (imgErr) {
      if (env?.NODE_ENV !== 'test') {
        console.warn(`Image embedding fallback to text-only for ${item.id}:`, imgErr.message);
      }
    }
  }

  const resolvedZone = resolveZoneId(item.zoneId, item.location);

  await updateItemEmbeddings(prisma, item.id, {
    imageEmbedding,
    textEmbedding,
    embedding: imageEmbedding || textEmbedding,
    colorSignature,
    zoneId: resolvedZone,
    embeddingStatus: 'ready',
    embeddingError: null,
  });

  await prisma.itemEvent.create({
    data: {
      itemId: item.id,
      actorId: item.userId,
      eventType: 'EMBEDDED',
      metadata: {
        hasImageEmbedding: Boolean(imageEmbedding),
        hasColorSignature: Boolean(colorSignature?.length),
        zoneId: resolvedZone,
      },
    },
  });

  if (matchingService) {
    await matchingService.runMatchingForItem(item.id, {
      linkedLostItemId: job.payload?.linkedLostItemId,
    });
  }

  await completeJob(prisma, job.id);
  return { processed: true, itemId: item.id };
}

export async function runEmbedBatch({
  prisma = defaultPrisma,
  env = loadEnv(process.env),
  embeddingService = createEmbeddingService(),
  matchingService = null,
  fetchFn = fetch,
  maxJobs = 5,
} = {}) {
  const resolvedMatchingService =
    matchingService ??
    createMatchingService({
      prisma,
      emailService: createEmailService(env),
      env,
    });

  let processedCount = 0;

  for (let i = 0; i < maxJobs; i += 1) {
    const job = await claimNextJob(prisma, [JOB_TYPE_EMBED_AND_MATCH]);
    if (!job) {
      break;
    }

    try {
      await processSingleEmbedJob({
        prisma,
        job,
        embeddingService,
        matchingService: resolvedMatchingService,
        fetchFn,
        env,
      });
      processedCount += 1;
    } catch (err) {
      const updatedJob = await failJob(prisma, job.id, err);
      const itemId = job?.payload?.itemId;
      if (itemId) {
        await prisma.item
          .update({
            where: { id: itemId },
            data: {
              embeddingStatus: updatedJob?.status === 'dead' ? 'failed' : 'pending',
              embeddingError: (err?.message || 'Embedding failed').slice(0, 500),
            },
          })
          .catch(() => {});
      }
    }
  }

  return processedCount;
}

async function runOneShotIpcTask() {
  const payload = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for IPC task')), 15000);
    process.once('message', (msg) => {
      clearTimeout(timer);
      resolve(msg);
    });
  });

  const embeddingService = createEmbeddingService();
  const buffer = Buffer.from(payload.imageBase64 || '', 'base64');
  const mimeType = payload.mimeType || 'image/jpeg';

  if (payload.task === 'ANALYZE_DRAFT') {
    const [dominantColors, imageEmbedding] = await Promise.all([
      extractColorSignature(buffer).catch(() => []),
      embeddingService.embedImageBuffer(buffer, mimeType),
    ]);
    const classification = await classifyImageCategories(imageEmbedding, embeddingService);
    process.send?.({
      type: 'TASK_RESULT',
      result: { ...classification, dominantColors },
    });
    return;
  }

  if (payload.task === 'VISUAL_SEARCH') {
    const [imageEmbedding, colorSignature] = await Promise.all([
      embeddingService.embedImageBuffer(buffer, mimeType),
      extractColorSignature(buffer).catch(() => []),
    ]);
    process.send?.({
      type: 'TASK_RESULT',
      result: { imageEmbedding, colorSignature },
    });
    return;
  }

  throw new Error(`Unknown one-shot ML task: ${payload.task}`);
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const runner =
    process.env.EMBED_TASK_MODE === 'oneshot' ? runOneShotIpcTask() : runEmbedBatch();

  runner
    .then(async () => {
      await disconnectPrisma(defaultPrisma);
      process.exit(0);
    })
    .catch(async (err) => {
      if (process.env.EMBED_TASK_MODE === 'oneshot' && typeof process.send === 'function') {
        try {
          process.send({ type: 'TASK_ERROR', error: err?.message || 'ML task failed' });
        } catch {
          // Ignore closed channel
        }
      }
      console.error('embed-runner fatal error:', err);
      await disconnectPrisma(defaultPrisma).catch(() => {});
      process.exit(1);
    });
}
