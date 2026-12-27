import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    CLIENT_ORIGIN: z
      .string()
      .default('http://localhost:5173')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean)
      )
      .superRefine((origins, ctx) => {
        if (origins.length === 0) {
          ctx.addIssue({
            code: 'custom',
            message: 'CLIENT_ORIGIN must contain at least one origin URL',
          });
          return;
        }
        for (const origin of origins) {
          if (origin === '*') {
            ctx.addIssue({
              code: 'custom',
              message: 'CLIENT_ORIGIN must not contain wildcard "*" when credentials are enabled',
            });
            continue;
          }
          const check = z.string().url().safeParse(origin);
          if (!check.success) {
            ctx.addIssue({
              code: 'custom',
              message: `Invalid origin URL in CLIENT_ORIGIN: ${origin}`,
            });
          }
        }
      }),
    TRUST_PROXY: z
      .union([z.boolean(), z.number(), z.string()])
      .optional()
      .transform((value) => {
        if (value === undefined || value === '') return undefined;
        if (typeof value === 'boolean') return value ? 1 : 0;
        if (typeof value === 'number') return value;
        const normalized = value.trim().toLowerCase();
        if (normalized === 'true') return 1;
        if (normalized === 'false') return 0;
        const parsed = Number.parseInt(normalized, 10);
        return Number.isNaN(parsed) ? undefined : parsed;
      }),
    GOOGLE_CLIENT_ID: z.string().min(1, 'GOOGLE_CLIENT_ID is required'),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    ALLOWED_EMAIL_DOMAINS: z
      .string()
      .optional()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((domain) => domain.trim().toLowerCase())
          .filter(Boolean)
      ),
    CLOUDINARY_CLOUD_NAME: z.string().optional(),
    CLOUDINARY_API_KEY: z.string().optional(),
    CLOUDINARY_API_SECRET: z.string().optional(),
    MATCH_SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.55),
    MATCH_MAX_RESULTS: z.coerce.number().int().min(1).max(20).default(5),
    ADMIN_EMAILS: z
      .string()
      .optional()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((email) => email.trim().toLowerCase())
          .filter(Boolean)
      ),
    JOB_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(3000),
    SUBPROCESS_MAX_OLD_SPACE_MB: z.coerce.number().int().positive().default(256),
    HANDOFF_ENCRYPTION_KEY: z.string().optional().default(''),
    CLIENT_URL: z.string().url().default('http://localhost:5173'),
    SMTP_HOST: z.string().optional().default(''),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_SECURE: z
      .union([z.boolean(), z.string()])
      .optional()
      .default(false)
      .transform((value) => (typeof value === 'boolean' ? value : value === 'true')),
    SMTP_USER: z.string().optional().default(''),
    SMTP_PASS: z.string().optional().default(''),
    EMAIL_FROM: z.string().min(1).default('FindIt Campus <noreply@findit.local>'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'test') {
      for (const key of [
        'CLOUDINARY_CLOUD_NAME',
        'CLOUDINARY_API_KEY',
        'CLOUDINARY_API_SECRET',
      ]) {
        if (!data[key] || !data[key].trim()) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required when NODE_ENV is not test`,
          });
        }
      }
    }
  })
  .transform((data) => ({
    ...data,
    TRUST_PROXY:
      data.TRUST_PROXY !== undefined
        ? data.TRUST_PROXY
        : data.NODE_ENV === 'production'
          ? 1
          : 0,
    CLOUDINARY_CLOUD_NAME: data.CLOUDINARY_CLOUD_NAME?.trim() || 'test',
    CLOUDINARY_API_KEY: data.CLOUDINARY_API_KEY?.trim() || 'test',
    CLOUDINARY_API_SECRET: data.CLOUDINARY_API_SECRET?.trim() || 'test',
  }));

export function loadEnv(source = process.env) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }
  return result.data;
}
