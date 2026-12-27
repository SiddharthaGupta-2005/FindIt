import { Router } from 'express';

export function createStatsRouter({ prisma }) {
  const router = Router();

  router.get('/public', async (_req, res, next) => {
    try {
      const [totalItems, returnedCount, openCount, activeMatchesCount] =
        await prisma.$transaction([
          prisma.item.count({ where: { quarantined: false } }),
          prisma.item.count({ where: { quarantined: false, status: 'resolved' } }),
          prisma.item.count({ where: { quarantined: false, status: 'open' } }),
          prisma.match.count({ where: { status: 'suggested' } }),
        ]);

      return res.status(200).json({
        totalItems,
        returnedCount,
        openCount,
        activeMatchesCount,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
