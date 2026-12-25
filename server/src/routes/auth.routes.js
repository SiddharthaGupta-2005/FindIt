import { Router } from 'express';
import { z } from 'zod';
import { createAuthController } from '../controllers/auth.controller.js';
import { createAuthRateLimiter } from '../middleware/rateLimit.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';

const googleLoginSchema = z.object({
  idToken: z.string().min(1, 'idToken is required'),
});

export function createAuthRouter({ prisma, verifyGoogleToken, env }) {
  const router = Router();
  const controller = createAuthController({ prisma, verifyGoogleToken, env });
  const requireAuth = createRequireAuth({ prisma, env });
  const authRateLimiter = createAuthRateLimiter(env);

  router.post(
    '/google',
    authRateLimiter,
    validate({ body: googleLoginSchema }),
    controller.googleLogin
  );
  router.get('/me', requireAuth, controller.me);
  router.post('/logout', controller.logout);

  return router;
}
