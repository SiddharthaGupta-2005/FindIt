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

const reviewClaimBodySchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

export function createClaimRouter({ prisma, emailService, env }) {
  const router = Router();
  const claimService = createClaimService({ prisma, emailService, env });
  const controller = createClaimController({ claimService });
  const requireAuth = createRequireAuth({ prisma, env });

  router.get('/mine', requireAuth, controller.listMyClaims);
  router.patch(
    '/:id',
    requireAuth,
    validate({ params: uuidParamSchema, body: reviewClaimBodySchema }),
    controller.reviewClaim
  );

  return router;
}

export function createItemClaimRouter({ prisma, emailService, env }) {
  const router = Router();
  const claimService = createClaimService({ prisma, emailService, env });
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
  router.patch(
    '/:id/resolve',
    requireAuth,
    validate({ params: uuidParamSchema }),
    controller.resolveItem
  );

  return router;
}
