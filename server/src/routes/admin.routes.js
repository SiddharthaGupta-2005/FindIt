import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import { SAFE_USER_SELECT } from '../repositories/item.repository.js';

const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

const reportActionSchema = z.object({
  action: z.enum(['dismiss', 'quarantine_item', 'restore_item']),
});

export function createAdminRouter({ prisma, jobWorker = null, env }) {
  const router = Router();
  const requireAuth = createRequireAuth({ prisma, env });

  router.use(requireAuth, requireAdmin);

  router.get('/metrics', async (_req, res, next) => {
    try {
      const [itemGroups, jobGroups, feedbackGroups] = await prisma.$transaction([
        prisma.item.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
        prisma.backgroundJob.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
        prisma.matchFeedback.groupBy({
          by: ['reason'],
          _count: { _all: true },
        }),
      ]);

      const itemsByStatus = Object.fromEntries(
        itemGroups.map((g) => [g.status, g._count._all])
      );
      const jobsByStatus = Object.fromEntries(
        jobGroups.map((g) => [g.status, g._count._all])
      );
      const feedbackByReason = Object.fromEntries(
        feedbackGroups.map((g) => [g.reason, g._count._all])
      );

      const mem = process.memoryUsage();
      const memory = {
        rssMb: Number((mem.rss / (1024 * 1024)).toFixed(2)),
        heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(2)),
      };

      return res.status(200).json({
        itemsByStatus,
        jobsByStatus,
        feedbackByReason,
        memory,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/jobs', async (_req, res, next) => {
    try {
      const jobs = await prisma.backgroundJob.findMany({
        where: { status: { in: ['failed', 'dead'] } },
        orderBy: { updatedAt: 'desc' },
        take: 50,
      });
      return res.status(200).json({ jobs });
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/jobs/:id/retry',
    validate({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const existing = await prisma.backgroundJob.findUnique({
          where: { id: req.params.id },
        });
        if (!existing) {
          return next(new AppError(404, 'JOB_NOT_FOUND', 'Job not found'));
        }
        if (!['failed', 'dead'].includes(existing.status)) {
          return next(
            new AppError(409, 'JOB_NOT_RETRYABLE', 'Only failed or dead jobs can be retried')
          );
        }

        const job = await prisma.backgroundJob.update({
          where: { id: existing.id },
          data: {
            status: 'pending',
            attempts: 0,
            lockedAt: null,
            lastError: null,
            runAfter: new Date(),
          },
        });

        if (jobWorker?.kick) {
          Promise.resolve(jobWorker.kick()).catch(() => {});
        }

        return res.status(200).json({ job });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get('/reports', async (_req, res, next) => {
    try {
      const reports = await prisma.itemReport.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          reporter: { select: SAFE_USER_SELECT },
          item: {
            include: {
              user: { select: SAFE_USER_SELECT },
            },
          },
        },
      });
      return res.status(200).json({ reports });
    } catch (err) {
      return next(err);
    }
  });

  router.patch(
    '/reports/:id',
    validate({ params: uuidParamSchema, body: reportActionSchema }),
    async (req, res, next) => {
      try {
        const updated = await prisma.$transaction(async (tx) => {
          const report = await tx.itemReport.findUnique({
            where: { id: req.params.id },
          });
          if (!report) {
            throw new AppError(404, 'REPORT_NOT_FOUND', 'Report not found');
          }

          const { action } = req.body;
          if (action === 'dismiss') {
            return tx.itemReport.update({
              where: { id: report.id },
              data: { status: 'dismissed' },
            });
          }

          const quarantine = action === 'quarantine_item';
          await tx.item.update({
            where: { id: report.itemId },
            data: { quarantined: quarantine },
          });

          await tx.itemEvent.create({
            data: {
              itemId: report.itemId,
              actorId: req.user.id,
              eventType: quarantine ? 'ADMIN_QUARANTINED' : 'ADMIN_RESTORED',
              metadata: { reportId: report.id },
            },
          });

          return tx.itemReport.update({
            where: { id: report.id },
            data: { status: 'resolved' },
          });
        });

        return res.status(200).json({ report: updated });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
