import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../middleware/errorHandler.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';

const uuidParamSchema = z.object({
  id: z.string().uuid(),
});

export function createNotificationRouter({ prisma, env }) {
  const router = Router();
  const requireAuth = createRequireAuth({ prisma, env });

  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const [notifications, unreadCount] = await prisma.$transaction([
        prisma.notification.findMany({
          where: { userId: req.user.id },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        prisma.notification.count({
          where: { userId: req.user.id, readAt: null },
        }),
      ]);

      return res.status(200).json({ unreadCount, notifications });
    } catch (err) {
      return next(err);
    }
  });

  router.patch('/read-all', requireAuth, async (req, res, next) => {
    try {
      await prisma.notification.updateMany({
        where: { userId: req.user.id, readAt: null },
        data: { readAt: new Date() },
      });
      return res.status(200).json({ ok: true });
    } catch (err) {
      return next(err);
    }
  });

  router.patch(
    '/:id/read',
    requireAuth,
    validate({ params: uuidParamSchema }),
    async (req, res, next) => {
      try {
        const existing = await prisma.notification.findUnique({
          where: { id: req.params.id },
        });
        if (!existing) {
          return next(new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found'));
        }
        if (existing.userId !== req.user.id) {
          return next(
            new AppError(403, 'FORBIDDEN', 'You can only mark your own notifications read')
          );
        }

        const notification = await prisma.notification.update({
          where: { id: existing.id },
          data: { readAt: existing.readAt ?? new Date() },
        });
        return res.status(200).json({ notification });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}

export function createEventsRouter({ prisma, notificationService, env }) {
  const router = Router();
  const requireAuth = createRequireAuth({ prisma, env });

  router.get('/stream', requireAuth, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write('retry: 5000\n\n');

    notificationService.addSseClient(req.user.id, res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 15000);

    if (typeof keepAlive.unref === 'function') {
      keepAlive.unref();
    }

    req.on('close', () => {
      clearInterval(keepAlive);
      notificationService.removeSseClient(req.user.id, res);
    });
  });

  return router;
}
