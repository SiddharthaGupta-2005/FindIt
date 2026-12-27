import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

const envPath = fileURLToPath(new URL('../.env.test', import.meta.url));
dotenv.config({ path: envPath, override: true });

const env = loadEnv({
  ...process.env,
  NODE_ENV: 'test',
  CLIENT_ORIGIN: 'http://localhost:5173,https://findit.example.com',
});

const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
});

const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8ffff3f0005fe02fea7d66b4c0000000049454e44ae426082',
  'hex'
);

function sameUnitVec() {
  const v = new Array(512).fill(0);
  v[7] = 1;
  return v;
}

const USER_A = {
  sub: 'sec-user-a',
  email: 'sec-alice@kiit.ac.in',
  email_verified: true,
  name: 'Sec Alice',
  picture: null,
};

const USER_B = {
  sub: 'sec-user-b',
  email: 'sec-bob@kiit.ac.in',
  email_verified: true,
  name: 'Sec Bob',
  picture: null,
};

const USER_C = {
  sub: 'sec-user-c',
  email: 'sec-carol@kiit.ac.in',
  email_verified: true,
  name: 'Sec Carol',
  picture: null,
};

const PROFILES = {
  [`tok-${USER_A.sub}`]: USER_A,
  [`tok-${USER_B.sub}`]: USER_B,
  [`tok-${USER_C.sub}`]: USER_C,
};

function createTestApp() {
  let uploadCalls = 0;

  const imageUploader = {
    async uploadImageBuffer() {
      uploadCalls += 1;
      return {
        imageUrl: `https://res.cloudinary.com/demo/image/upload/findit/items/sec-${uploadCalls}.png`,
        imagePublicId: `findit/items/sec-${uploadCalls}`,
      };
    },
    async deleteImage() {
      return { result: 'ok' };
    },
  };

  const embeddingService = {
    async embedImageBuffer() {
      return sameUnitVec();
    },
    async embedText() {
      return sameUnitVec();
    },
  };

  const emailService = {
    async sendMatchNotification() {},
    async sendNewClaimNotification() {},
    async sendClaimApprovedNotification() {},
    async sendClaimRejectedNotification() {},
  };

  const app = createApp({
    prisma,
    verifyGoogleToken: async (idToken) => {
      const profile = PROFILES[idToken];
      if (!profile) throw new Error(`Unknown token: ${idToken}`);
      return profile;
    },
    imageUploader,
    embeddingService,
    emailService,
    env,
  });

  return { app, getUploadCalls: () => uploadCalls };
}

async function loginAs(app, profile) {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/google')
    .send({ idToken: `tok-${profile.sub}` });
  assert.equal(res.status, 200);
  return agent;
}

beforeEach(async () => {
  await prisma.claim.deleteMany();
  await prisma.match.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
});

after(async () => {
  await prisma.claim.deleteMany();
  await prisma.match.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Security regression suite', () => {
  it('sets Helmet security headers and enforces strict CORS allowlist', async () => {
    const { app } = createTestApp();

    const health = await request(app).get('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.headers['x-powered-by'], undefined);
    assert.equal(health.headers['x-content-type-options'], 'nosniff');

    const evilCors = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');
    assert.equal(evilCors.status, 200);
    assert.equal(evilCors.headers['access-control-allow-origin'], undefined);

    const allowedCors = await request(app)
      .get('/api/health')
      .set('Origin', 'https://findit.example.com');
    assert.equal(allowedCors.status, 200);
    assert.equal(
      allowedCors.headers['access-control-allow-origin'],
      'https://findit.example.com'
    );
    assert.equal(allowedCors.headers['access-control-allow-credentials'], 'true');
  });

  it('rejects spoofed image uploads failing magic-byte validation and accepts real PNGs', async () => {
    const { app, getUploadCalls } = createTestApp();
    const alice = await loginAs(app, USER_A);

    const spoofed = await alice
      .post('/api/items')
      .field('type', 'found')
      .field('title', 'Spoofed Image Upload')
      .field('description', 'Plain text pretending to be a PNG')
      .field('category', 'other')
      .field('location', 'Library')
      .field('verificationQuestion', 'What is inside the pouch?')
      .attach('image', Buffer.from('not a real png'), {
        filename: 'fake.png',
        contentType: 'image/png',
      });

    assert.equal(spoofed.status, 400);
    assert.equal(spoofed.body.code, 'INVALID_IMAGE_SIGNATURE');
    assert.equal(getUploadCalls(), 0);

    const valid = await alice
      .post('/api/items')
      .field('type', 'found')
      .field('title', 'Real PNG Image Upload')
      .field('description', 'Valid PNG magic byte header')
      .field('category', 'other')
      .field('location', 'Library')
      .field('verificationQuestion', 'What sticker is on the back?')
      .attach('image', TINY_PNG, {
        filename: 'real.png',
        contentType: 'image/png',
      });

    assert.equal(valid.status, 201);
    assert.equal(getUploadCalls(), 1);
  });

  it('blocks IDOR attempts across items, matches, and claims', async () => {
    const { app } = createTestApp();
    const alice = await loginAs(app, USER_A);
    const bob = await loginAs(app, USER_B);
    const carol = await loginAs(app, USER_C);

    const foundA = await alice.post('/api/items').send({
      type: 'found',
      title: 'Alice Found Keys',
      description: 'Found set of brass keys near gate',
      category: 'keys',
      location: 'Main Gate',
      verificationQuestion: 'What tag is attached?',
    });
    assert.equal(foundA.status, 201);
    const foundAId = foundA.body.item.id;

    // Creates a match between Alice (found) and Bob (lost)
    const lostB = await bob.post('/api/items').send({
      type: 'lost',
      title: 'Bob Lost Keys',
      description: 'Lost set of brass keys near gate',
      category: 'keys',
      location: 'Main Gate',
    });
    assert.equal(lostB.status, 201);

    const aliceMatches = await alice.get('/api/matches');
    assert.equal(aliceMatches.status, 200);
    assert.equal(aliceMatches.body.matches.length, 1);
    const matchId = aliceMatches.body.matches[0].id;

    assert.equal((await bob.delete(`/api/items/${foundAId}`)).status, 403);
    assert.equal((await bob.patch(`/api/items/${foundAId}/resolve`)).status, 403);
    assert.equal((await bob.get(`/api/items/${foundAId}/claims`)).status, 403);
    assert.equal((await bob.get(`/api/items/${foundAId}/matches`)).status, 403);
    assert.equal(
      (await carol.patch(`/api/matches/${matchId}`).send({ status: 'dismissed' })).status,
      403
    );
  });

  it('never leaks user email addresses across public, match, pending, or rejected responses', async () => {
    const { app } = createTestApp();
    const alice = await loginAs(app, USER_A);
    const bob = await loginAs(app, USER_B);

    const foundA = await alice.post('/api/items').send({
      type: 'found',
      title: 'Found Silver Watch',
      description: 'Silver watch found in library room',
      category: 'other',
      location: 'Library',
      verificationQuestion: 'What engraving is on the clasp?',
    });
    const foundAId = foundA.body.item.id;

    await bob.post('/api/items').send({
      type: 'lost',
      title: 'Lost Silver Watch',
      description: 'Silver watch lost in library room',
      category: 'other',
      location: 'Library',
    });

    const claimRes = await bob
      .post(`/api/items/${foundAId}/claims`)
      .send({ answer: 'Pending answer' });
    assert.equal(claimRes.status, 201);
    const claimId = claimRes.body.claim.id;

    const endpoints = [
      await request(app).get('/api/items'),
      await request(app).get(`/api/items/${foundAId}`),
      await alice.get('/api/matches'),
      await alice.get(`/api/items/${foundAId}/claims`),
      await bob.get('/api/claims/mine'),
    ];

    for (const res of endpoints) {
      assert.equal(res.status, 200);
      const serialized = JSON.stringify(res.body);
      assert.ok(!serialized.includes(USER_A.email), `Leaked ${USER_A.email}`);
      assert.ok(!serialized.includes(USER_B.email), `Leaked ${USER_B.email}`);
    }

    // Reject claim and re-check claimant view
    const rejected = await alice
      .patch(`/api/claims/${claimId}`)
      .send({ status: 'rejected' });
    assert.equal(rejected.status, 200);

    const bobRejected = await bob.get('/api/claims/mine');
    assert.equal(bobRejected.status, 200);
    const serializedRejected = JSON.stringify(bobRejected.body);
    assert.ok(!serializedRejected.includes(USER_A.email));
    assert.ok(!serializedRejected.includes(USER_B.email));
  });

  it('enforces admin RBAC, protects handoff PIN from finder, and keeps clarification & timeline PII-free', async () => {
    const { app } = createTestApp();
    const alice = await loginAs(app, USER_A);
    const bob = await loginAs(app, USER_B);

    // Non-admin blocked from admin endpoints
    assert.equal((await alice.get('/api/admin/metrics')).status, 403);
    assert.equal((await alice.get('/api/admin/jobs')).status, 403);
    assert.equal((await alice.get('/api/admin/reports')).status, 403);

    const found = await alice.post('/api/items').send({
      type: 'found',
      title: 'Found Security Test Wallet',
      description: 'Black leather wallet',
      category: 'wallet',
      location: 'Central Library',
      verificationQuestion: 'What color is the inner lining?',
    });
    const itemId = found.body.item.id;

    const claim = await bob
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'Dark blue lining' });
    const claimId = claim.body.claim.id;

    const clarify = await alice
      .post(`/api/claims/${claimId}/clarify`)
      .send({ question: 'Any initials inside?' });
    assert.equal(clarify.status, 200);
    assert.ok(!JSON.stringify(clarify.body).includes(USER_A.email));
    assert.ok(!JSON.stringify(clarify.body).includes(USER_B.email));

    const reply = await bob
      .post(`/api/claims/${claimId}/reply`)
      .send({ answer: 'R.K. stamped inside' });
    assert.equal(reply.status, 200);
    assert.ok(!JSON.stringify(reply.body).includes(USER_A.email));
    assert.ok(!JSON.stringify(reply.body).includes(USER_B.email));

    const approved = await alice
      .patch(`/api/claims/${claimId}`)
      .send({ status: 'approved' });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.claim.handoffCode, undefined);
    assert.equal(approved.body.claim.handoffCodeHash, undefined);
    assert.equal(approved.body.claim.handoffCodeEnc, undefined);

    const finderList = await alice.get(`/api/items/${itemId}/claims`);
    assert.equal(finderList.body.claims[0].handoffCode, undefined);

    const timeline = await request(app).get(`/api/items/${itemId}/timeline`);
    assert.equal(timeline.status, 200);
    assert.ok(!JSON.stringify(timeline.body).includes(USER_A.email));
    assert.ok(!JSON.stringify(timeline.body).includes(USER_B.email));

    const stats = await request(app).get('/api/stats/public');
    assert.equal(stats.status, 200);
    assert.ok(!JSON.stringify(stats.body).includes(USER_A.email));
  });
});
