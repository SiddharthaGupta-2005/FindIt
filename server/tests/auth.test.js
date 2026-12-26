import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { AppError } from '../src/middleware/errorHandler.js';
import { AUTH_COOKIE_NAME } from '../src/services/jwt.service.js';

const envPath = fileURLToPath(new URL('../.env.test', import.meta.url));
dotenv.config({ path: envPath, override: true });

const baseEnv = loadEnv(process.env);
const prisma = new PrismaClient({
  datasources: { db: { url: baseEnv.DATABASE_URL } },
});

function buildTestApp({ verifyGoogleToken, envOverrides = {} }) {
  const env = loadEnv({
    ...process.env,
    NODE_ENV: 'test',
    ...envOverrides,
  });
  return createApp({ prisma, verifyGoogleToken, env });
}

beforeEach(async () => {
  await prisma.user.deleteMany();
});

after(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Auth endpoints', () => {
  it('POST /api/auth/google creates user and sets HttpOnly findit_token cookie', async () => {
    const app = buildTestApp({
      verifyGoogleToken: async (idToken) => {
        assert.equal(idToken, 'valid-token-1');
        return {
          sub: 'google-sub-123',
          email: 'Alice@Example.com',
          email_verified: true,
          name: 'Alice Smith',
          picture: 'https://example.com/alice.png',
        };
      },
    });

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'valid-token-1' });

    assert.equal(res.status, 200);
    assert.ok(res.body.user);
    assert.equal(res.body.user.email, 'alice@example.com');
    assert.equal(res.body.user.name, 'Alice Smith');
    assert.equal(res.body.user.avatarUrl, 'https://example.com/alice.png');
    assert.equal(res.body.user.role, 'student');
    assert.equal(res.body.user.googleSub, undefined);

    const cookies = res.headers['set-cookie'];
    assert.ok(Array.isArray(cookies));
    const authCookie = cookies.find((c) => c.startsWith(`${AUTH_COOKIE_NAME}=`));
    assert.ok(authCookie, 'Expected findit_token cookie to be set');
    assert.match(authCookie, /HttpOnly/i);

    const count = await prisma.user.count();
    assert.equal(count, 1);
  });

  it('POST /api/auth/google updates existing user on repeat login without duplicating', async () => {
    let profile = {
      sub: 'google-sub-repeat',
      email: 'bob@example.com',
      email_verified: true,
      name: 'Bob Original',
      picture: 'https://example.com/bob-v1.png',
    };
    const app = buildTestApp({
      verifyGoogleToken: async () => profile,
    });

    const first = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'token-v1' });
    assert.equal(first.status, 200);
    const firstId = first.body.user.id;

    profile = {
      sub: 'google-sub-repeat',
      email: 'bob@example.com',
      email_verified: true,
      name: 'Bob Updated',
      picture: 'https://example.com/bob-v2.png',
    };

    const second = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'token-v2' });
    assert.equal(second.status, 200);
    assert.equal(second.body.user.id, firstId);
    assert.equal(second.body.user.name, 'Bob Updated');
    assert.equal(second.body.user.avatarUrl, 'https://example.com/bob-v2.png');

    const count = await prisma.user.count();
    assert.equal(count, 1);
  });

  it('POST /api/auth/google returns 400 when idToken is missing or empty', async () => {
    const app = buildTestApp({
      verifyGoogleToken: async () => {
        throw new Error('Should not be called');
      },
    });

    const missing = await request(app).post('/api/auth/google').send({});
    assert.equal(missing.status, 400);
    assert.equal(missing.body.error, 'Validation failed');

    const empty = await request(app).post('/api/auth/google').send({ idToken: '' });
    assert.equal(empty.status, 400);
    assert.equal(empty.body.error, 'Validation failed');
  });

  it('POST /api/auth/google returns 401 when Google token verification fails', async () => {
    const app = buildTestApp({
      verifyGoogleToken: async () => {
        throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Invalid or expired Google token');
      },
    });

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'bad-token' });

    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'INVALID_GOOGLE_TOKEN');
  });

  it('POST /api/auth/google returns 403 when Google email is not verified', async () => {
    const app = buildTestApp({
      verifyGoogleToken: async () => ({
        sub: 'google-sub-unverified',
        email: 'unverified@example.com',
        email_verified: false,
        name: 'Unverified User',
        picture: null,
      }),
    });

    const res = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'unverified-token' });

    assert.equal(res.status, 403);
    assert.equal(res.body.error, 'Google account email is not verified');
    assert.equal(await prisma.user.count(), 0);
  });

  it('POST /api/auth/google enforces ALLOWED_EMAIL_DOMAINS when configured', async () => {
    let email = 'outsider@gmail.com';
    const app = buildTestApp({
      envOverrides: { ALLOWED_EMAIL_DOMAINS: 'kiit.ac.in' },
      verifyGoogleToken: async () => ({
        sub: `sub-${email}`,
        email,
        email_verified: true,
        name: 'Domain Test',
        picture: null,
      }),
    });

    const blocked = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'domain-test-token' });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error, 'Email domain is not allowed');

    email = 'student@kiit.ac.in';
    const allowed = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'domain-test-token' });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.body.user.email, 'student@kiit.ac.in');
  });

  it('GET /api/auth/me works with valid cookie and rejects missing or tampered cookies', async () => {
    const app = buildTestApp({
      verifyGoogleToken: async () => ({
        sub: 'google-sub-me',
        email: 'me@example.com',
        email_verified: true,
        name: 'Me User',
        picture: 'https://example.com/me.png',
      }),
    });

    const unauth = await request(app).get('/api/auth/me');
    assert.equal(unauth.status, 401);

    const tampered = await request(app)
      .get('/api/auth/me')
      .set('Cookie', `${AUTH_COOKIE_NAME}=not.a.valid.jwt`);
    assert.equal(tampered.status, 401);

    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/google')
      .send({ idToken: 'valid-me-token' });
    assert.equal(login.status, 200);

    const me = await agent.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'me@example.com');
    assert.equal(me.body.user.id, login.body.user.id);
  });

  it('POST /api/auth/logout clears cookie so subsequent GET /api/auth/me returns 401', async () => {
    const app = buildTestApp({
      verifyGoogleToken: async () => ({
        sub: 'google-sub-logout',
        email: 'logout@example.com',
        email_verified: true,
        name: 'Logout User',
        picture: null,
      }),
    });

    const agent = request.agent(app);
    const login = await agent
      .post('/api/auth/google')
      .send({ idToken: 'valid-logout-token' });
    assert.equal(login.status, 200);

    const logout = await agent.post('/api/auth/logout');
    assert.equal(logout.status, 200);
    assert.deepEqual(logout.body, { ok: true });

    const cookies = logout.headers['set-cookie'];
    assert.ok(Array.isArray(cookies));
    const cleared = cookies.find((c) => c.startsWith(`${AUTH_COOKIE_NAME}=;`));
    assert.ok(cleared, 'Expected findit_token cookie to be cleared');

    const afterLogout = await agent.get('/api/auth/me');
    assert.equal(afterLogout.status, 401);
  });

  it('POST /api/auth/google updates googleSub cleanly when email already exists with a different googleSub', async () => {
    let sub = 'google-sub-old';
    const app = buildTestApp({
      verifyGoogleToken: async () => ({
        sub,
        email: 'migrated@example.com',
        email_verified: true,
        name: 'Migrated User',
        picture: null,
      }),
    });

    const first = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'tok-old' });
    assert.equal(first.status, 200);

    sub = 'google-sub-new';
    const second = await request(app)
      .post('/api/auth/google')
      .send({ idToken: 'tok-new' });
    assert.equal(second.status, 200);
    assert.equal(second.body.user.id, first.body.user.id);
    assert.equal(await prisma.user.count(), 1);
  });
});
