import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { createErrorHandler } from './middleware/errorHandler.js';
import { createGlobalRateLimiter } from './middleware/rateLimit.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createClaimRouter, createItemClaimRouter } from './routes/claim.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createItemRouter } from './routes/item.routes.js';
import { createItemMatchRouter, createMatchRouter } from './routes/match.routes.js';
import {
  createEventsRouter,
  createNotificationRouter,
} from './routes/notification.routes.js';
import { createReportRouter } from './routes/report.routes.js';
import { createStatsRouter } from './routes/stats.routes.js';
import { createCloudinaryService } from './services/cloudinary.service.js';
import { createEmailService } from './services/email.service.js';
import { createEmbeddingService } from './services/embedding.service.js';
import { createMatchingService } from './services/matching.service.js';
import { createNotificationService } from './services/notification.service.js';

export function createApp({
  prisma,
  verifyGoogleToken,
  imageUploader,
  embeddingService,
  emailService,
  notificationService,
  jobWorker = null,
  syncJobs,
  env,
}) {
  const app = express();
  const resolvedImageUploader = imageUploader ?? createCloudinaryService(env);
  const resolvedEmbeddingService = embeddingService ?? createEmbeddingService();
  const resolvedEmailService = emailService ?? createEmailService(env);
  const resolvedNotificationService =
    notificationService ?? createNotificationService();
  const resolvedSyncJobs = syncJobs ?? env.NODE_ENV === 'test';
  const matchingService = createMatchingService({
    prisma,
    emailService: resolvedEmailService,
    notificationService: resolvedNotificationService,
    env,
  });

  if (env.TRUST_PROXY) {
    app.set('trust proxy', env.TRUST_PROXY);
  }

  const allowedOrigins = Array.isArray(env.CLIENT_ORIGIN)
    ? env.CLIENT_ORIGIN
    : String(env.CLIENT_ORIGIN || '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', createGlobalRateLimiter(env));

  app.use('/api/health', createHealthRouter(prisma));
  app.use('/api/stats', createStatsRouter({ prisma }));
  app.use('/api/auth', createAuthRouter({ prisma, verifyGoogleToken, env }));
  app.use(
    '/api/notifications',
    createNotificationRouter({ prisma, env })
  );
  app.use(
    '/api/events',
    createEventsRouter({
      prisma,
      notificationService: resolvedNotificationService,
      env,
    })
  );
  app.use('/api/admin', createAdminRouter({ prisma, jobWorker, env }));
  app.use('/api/matches', createMatchRouter({ prisma, env }));
  app.use(
    '/api/claims',
    createClaimRouter({
      prisma,
      emailService: resolvedEmailService,
      notificationService: resolvedNotificationService,
      env,
    })
  );
  app.use('/api/items', createItemMatchRouter({ prisma, env }));
  app.use(
    '/api/items',
    createItemClaimRouter({
      prisma,
      emailService: resolvedEmailService,
      notificationService: resolvedNotificationService,
      env,
    })
  );
  app.use('/api/items', createReportRouter({ prisma, env }));
  app.use(
    '/api/items',
    createItemRouter({
      prisma,
      imageUploader: resolvedImageUploader,
      embeddingService: resolvedEmbeddingService,
      matchingService,
      jobWorker,
      syncJobs: resolvedSyncJobs,
      env,
    })
  );

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use(createErrorHandler(env));

  return app;
}
