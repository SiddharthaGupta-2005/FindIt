import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';

const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

const reportBodySchema = z.object({
  reason: z.enum(['spam', 'inappropriate', 'pii_leak', 'fake_listing', 'other']),
  notes: z.string().trim().max(300).optional(),
});

export function createReportRouter({ prisma, env }) {
  const router = Router();
  const requireAuth = createRequireAuth({ prisma, env });

  router.post(
    '/:id/report',
    requireAuth,
    validate({ params: uuidParamSchema, body: reportBodySchema }),
    async (req, res, next) => {
      try {
        const result = await prisma.$transaction(async (tx) => {
          const item = await tx.item.findUnique({
            where: { id: req.params.id },
            select: { id: true, userId: true, quarantined: true },
          });

          if (!item) {
            throw new AppError(404, 'ITEM_NOT_FOUND', 'Item not found');
          }

          let report;
          try {
            report = await tx.itemReport.create({
              data: {
                itemId: item.id,
                reporterId: req.user.id,
                reason: req.body.reason,
                notes: req.body.notes ?? null,
              },
            });
          } catch (err) {
            if (err?.code === 'P2002') {
              throw new AppError(
                409,
                'DUPLICATE_REPORT',
                'You have already reported this item'
              );
            }
            throw err;
          }

          const openReports = await tx.itemReport.count({
            where: { itemId: item.id, status: 'open' },
          });

          let quarantined = item.quarantined;
          if (openReports >= 3 && !item.quarantined) {
            await tx.item.update({
              where: { id: item.id },
              data: { quarantined: true },
            });
            quarantined = true;
            await tx.itemEvent.create({
              data: {
                itemId: item.id,
                actorId: null,
                eventType: 'AUTO_QUARANTINED',
                metadata: { openReports },
              },
            });
          }

          return { report, quarantined };
        });

        return res.status(201).json(result);
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
