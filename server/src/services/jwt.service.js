import jwt from 'jsonwebtoken';
import { AppError } from '../middleware/errorHandler.js';

export const AUTH_COOKIE_NAME = 'findit_token';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function signAuthToken(user, env) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
    },
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '7d',
    }
  );
}

export function verifyAuthToken(token, env) {
  try {
    return jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
  } catch (_err) {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired session');
  }
}

export function getCookieOptions(env) {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
    sameSite: env.COOKIE_SAME_SITE,
    path: '/',
    maxAge: SEVEN_DAYS_MS,
  };
}

export function getClearCookieOptions(env) {
  const { maxAge: _maxAge, ...options } = getCookieOptions(env);
  return options;
}
