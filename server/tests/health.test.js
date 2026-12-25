import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

const envPath = fileURLToPath(new URL('../.env.test', import.meta.url));
dotenv.config({ path: envPath, override: true });

const env = loadEnv(process.env);
const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
});

const app = createApp({
  prisma,
  verifyGoogleToken: async () => {
    throw new Error('Not used in health tests');
  },
  env,
});

after(async () => {
  await prisma.$disconnect();
});

describe('GET /api/health', () => {
  it('returns 200 with db up, pgvector true, and strips X-Powered-By', async () => {
    const res = await request(app).get('/api/health');

    assert.equal(res.status, 200);
    assert.deepEqual(res.body, {
      status: 'ok',
      db: 'up',
      pgvector: true,
    });
    assert.equal(res.headers['x-powered-by'], undefined);
  });

  it('returns 404 for unknown routes', async () => {
    const res = await request(app).get('/api/nonexistent');
    assert.equal(res.status, 404);
    assert.deepEqual(res.body, { error: 'Not found' });
  });
});
