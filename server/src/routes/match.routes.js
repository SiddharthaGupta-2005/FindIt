import { Router } from 'express';
import { z } from 'zod';
import { createMatchController } from '../controllers/match.controller.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';

const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

const dismissMatchBodySchema = z.object({
  status: z.enum(['dismissed']),
  dismissReason: z
    .enum(['wrong_color', 'different_item', 'wrong_location', 'already_resolved', 'other'])
    .optional(),
});

export function createMatchRouter({ prisma, env }) {
  const router = Router();
  const controller = createMatchController({ prisma });
  const requireAuth = createRequireAuth({ prisma, env });

  router.get('/', requireAuth, controller.listMyMatches);
  router.patch(
    '/:id',
    requireAuth,
    validate({ params: uuidParamSchema, body: dismissMatchBodySchema }),
    controller.dismissMatch
  );

  return router;
}

export function createItemMatchRouter({ prisma, env }) {
  const router = Router();
  const controller = createMatchController({ prisma });
  const requireAuth = createRequireAuth({ prisma, env });

  router.get(
    '/:id/matches',
    requireAuth,
    validate({ params: uuidParamSchema }),
    controller.listItemMatches
  );

  return router;
}
