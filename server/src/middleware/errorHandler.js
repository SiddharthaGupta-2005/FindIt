import multer from 'multer';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function createErrorHandler(env = process.env) {
  return (err, _req, res, _next) => {
    if (err instanceof ZodError) {
      return res.status(400).json({
        error: 'Validation failed',
        details: err.flatten(),
      });
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          error: 'Image must be 5 MB or smaller',
          code: 'FILE_TOO_LARGE',
        });
      }
      return res.status(400).json({
        error: err.message,
        code: 'UPLOAD_ERROR',
      });
    }

    if (err instanceof AppError) {
      return res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
      });
    }

    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({
        error: 'Invalid JSON payload',
        code: 'INVALID_JSON',
      });
    }

    if (env.NODE_ENV !== 'test') {
      console.error(err);
    }

    const payload = { error: 'Internal server error' };
    if (env.NODE_ENV !== 'production' && err?.stack) {
      payload.message = err.message;
    }
    return res.status(500).json(payload);
  };
}
