import { rateLimit } from 'express-rate-limit';

export function createGlobalRateLimiter(env) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    message: {
      error: 'Too many requests, please try again later',
      code: 'RATE_LIMITED',
    },
  });
}

export function createAuthRateLimiter(env) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    message: {
      error: 'Too many authentication requests, please try again later',
      code: 'RATE_LIMITED',
    },
  });
}

export function createClaimRateLimiter(env) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    message: {
      error: 'Too many claim requests, please try again later',
      code: 'RATE_LIMITED',
    },
  });
}

export function createVisualSearchRateLimiter(env) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    message: {
      error: 'Too many visual search requests, please try again later',
      code: 'RATE_LIMITED',
    },
  });
}

export function createAnalyzeDraftRateLimiter(env) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    message: {
      error: 'Too many draft analysis requests, please try again later',
      code: 'RATE_LIMITED',
    },
  });
}
