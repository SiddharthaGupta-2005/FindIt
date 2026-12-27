import { AUTH_COOKIE_NAME, verifyAuthToken } from '../services/jwt.service.js';
import { findUserById, toSafeUser } from '../repositories/user.repository.js';
import { AppError } from './errorHandler.js';

export function createRequireAuth({ prisma, env }) {
  return async (req, _res, next) => {
    try {
      const token = req.cookies?.[AUTH_COOKIE_NAME];
      if (!token) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
      }

      const payload = verifyAuthToken(token, env);
      const userId = payload?.sub;
      if (!userId || typeof userId !== 'string') {
        throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired session');
      }

      const user = await findUserById(prisma, userId);
      if (!user) {
        throw new AppError(401, 'UNAUTHORIZED', 'User not found');
      }

      req.user = toSafeUser(user);
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function createOptionalAuth({ prisma, env }) {
  return async (req, _res, next) => {
    try {
      const token = req.cookies?.[AUTH_COOKIE_NAME];
      if (!token) {
        return next();
      }
      const payload = verifyAuthToken(token, env);
      const userId = payload?.sub;
      if (!userId || typeof userId !== 'string') {
        return next();
      }
      const user = await findUserById(prisma, userId);
      if (user) {
        req.user = toSafeUser(user);
      }
      return next();
    } catch {
      return next();
    }
  };
}
