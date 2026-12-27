import { Router } from 'express';
import { z } from 'zod';
import { createClaimController } from '../controllers/claim.controller.js';
import { createClaimRateLimiter } from '../middleware/rateLimit.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import { createClaimService } from '../services/claim.service.js';

const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

const createClaimBodySchema = z.object({
  answer: z.string().trim().min(2).max(500),
});

const clarifyBodySchema = z.object({
  question: z.string().trim().min(5).max(200),
});

const replyClarificationBodySchema = z.object({
  answer: z.string().trim().min(2).max(500),
});

const reviewClaimBodySchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

const confirmHandoffBodySchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});

export function createClaimRouter({ prisma, emailService, notificationService = null, env }) {
  const router = Router();
  const claimService = createClaimService({
    prisma,
    emailService,
    notificationService,
    env,
  });
  const controller = createClaimController({ claimService });
  const requireAuth = createRequireAuth({ prisma, env });

  router.get('/mine', requireAuth, controller.listMyClaims);
  router.post(
    '/:id/clarify',
    requireAuth,
    validate({ params: uuidParamSchema, body: clarifyBodySchema }),
    controller.requestClarification
  );
  router.post(
    '/:id/reply',
    requireAuth,
    validate({ params: uuidParamSchema, body: replyClarificationBodySchema }),
    controller.replyClarification
  );
  router.patch(
    '/:id',
    requireAuth,
    validate({ params: uuidParamSchema, body: reviewClaimBodySchema }),
    controller.reviewClaim
  );

  return router;
}

export function createItemClaimRouter({
  prisma,
  emailService,
  notificationService = null,
  env,
}) {
  const router = Router();
  const claimService = createClaimService({
    prisma,
    emailService,
    notificationService,
    env,
  });
  const controller = createClaimController({ claimService });
  const requireAuth = createRequireAuth({ prisma, env });
  const claimRateLimiter = createClaimRateLimiter(env);

  router.post(
    '/:id/claims',
    requireAuth,
    claimRateLimiter,
    validate({ params: uuidParamSchema, body: createClaimBodySchema }),
    controller.createClaim
  );
  router.get(
    '/:id/claims',
    requireAuth,
    validate({ params: uuidParamSchema }),
    controller.listItemClaims
  );
  router.post(
    '/:id/confirm-handoff',
    requireAuth,
    validate({ params: uuidParamSchema, body: confirmHandoffBodySchema }),
    controller.confirmHandoff
  );
  router.patch(
    '/:id/resolve',
    requireAuth,
    validate({ params: uuidParamSchema }),
    controller.resolveItem
  );

  return router;
}
