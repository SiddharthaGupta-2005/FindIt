import { Router } from 'express';

export function createHealthRouter(prisma) {
  const router = Router();

  router.get('/', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      const extensions = await prisma.$queryRaw`
        SELECT extname FROM pg_extension WHERE extname = 'vector'
      `;
      const hasPgvector = Array.isArray(extensions) && extensions.length > 0;

      if (!hasPgvector) {
        return res.status(503).json({
          status: 'degraded',
          db: 'up',
          pgvector: false,
        });
      }

      return res.status(200).json({
        status: 'ok',
        db: 'up',
        pgvector: true,
      });
    } catch (_err) {
      return res.status(503).json({
        status: 'error',
        db: 'down',
        pgvector: false,
      });
    }
  });

  return router;
}
