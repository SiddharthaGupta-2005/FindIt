import 'dotenv/config';
import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { disconnectPrisma, prisma } from './db/prisma.js';
import { createGoogleTokenVerifier } from './services/googleAuth.service.js';
import { createJobWorker } from './services/jobWorker.service.js';
import { createNotificationService } from './services/notification.service.js';

const env = loadEnv(process.env);
const verifyGoogleToken = createGoogleTokenVerifier(env.GOOGLE_CLIENT_ID);
const notificationService = createNotificationService();
const jobWorker = createJobWorker({ prisma, notificationService, env });
const app = createApp({
  prisma,
  verifyGoogleToken,
  notificationService,
  jobWorker,
  syncJobs: env.NODE_ENV === 'test',
  env,
});

const server = app.listen(env.PORT, () => {
  console.log(`FindIt API listening on http://localhost:${env.PORT}`);
  if (env.NODE_ENV !== 'test') {
    jobWorker.start();
  }
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down gracefully...`);

  await jobWorker.stop().catch(() => {});

  server.close(async () => {
    try {
      await disconnectPrisma(prisma);
      process.exit(0);
    } catch (err) {
      console.error('Error during shutdown:', err);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
