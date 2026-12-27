import { AppError } from './errorHandler.js';

export function requireAdmin(req, _res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return next(new AppError(403, 'FORBIDDEN', 'Admin privileges required'));
  }
  return next();
}
