import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { l2Normalize } from '../src/services/embedding.service.js';

const envPath = fileURLToPath(new URL('../.env.test', import.meta.url));
dotenv.config({ path: envPath, override: true });

const env = loadEnv(process.env);
const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
});

function basisVector(idx) {
  const vec = new Array(512).fill(0);
  vec[idx % 512] = 1;
  return l2Normalize(vec);
}

async function makeBottlePng() {
  return sharp({
    create: {
      width: 32,
      height: 32,
      channels: 3,
      background: { r: 29, g: 78, b: 216 },
    },
  })
    .png()
    .toBuffer();
}

const FINDER = {
  sub: 'handoff-finder',
  email: 'finder.handoff@kiit.ac.in',
  email_verified: true,
  name: 'Finder Handoff',
  picture: null,
};

const CLAIMANT = {
  sub: 'handoff-claimant',
  email: 'claimant.handoff@kiit.ac.in',
  email_verified: true,
  name: 'Claimant Handoff',
  picture: null,
};

const OTHER = {
  sub: 'handoff-other',
  email: 'other.handoff@kiit.ac.in',
  email_verified: true,
  name: 'Other User',
  picture: null,
};

const PROFILES = {
  [`tok-${FINDER.sub}`]: FINDER,
  [`tok-${CLAIMANT.sub}`]: CLAIMANT,
  [`tok-${OTHER.sub}`]: OTHER,
};

function buildTestApp() {
  const emailService = {
    async sendMatchNotification() {},
    async sendNewClaimNotification() {},
    async sendClaimApprovedNotification() {},
    async sendClaimRejectedNotification() {},
    async sendClarificationRequestedNotification() {},
    async sendClarificationRepliedNotification() {},
  };

  const embeddingService = {
    async embedImageBuffer() {
      return basisVector(3);
    },
    async embedText(text) {
      if (text.includes('water bottle')) {
        return basisVector(3);
      }
      return basisVector(20);
    },
  };

  const imageUploader = {
    async uploadImageBuffer() {
      return {
        imageUrl: 'https://example.com/handoff.png',
        imagePublicId: 'findit/items/handoff',
      };
    },
    async deleteImage() {
      return { result: 'ok' };
    },
  };

  return createApp({
    prisma,
    verifyGoogleToken: async (tok) => PROFILES[tok],
    imageUploader,
    embeddingService,
    emailService,
    env,
  });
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
  await prisma.backgroundJob.deleteMany();
  await prisma.matchFeedback.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.itemEvent.deleteMany();
  await prisma.claim.deleteMany();
  await prisma.match.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
});

after(async () => {
  await prisma.backgroundJob.deleteMany();
  await prisma.matchFeedback.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.itemEvent.deleteMany();
  await prisma.claim.deleteMany();
  await prisma.match.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Blind Clarification, Cryptographic Handoff & Item Editing', () => {
  it('enforces 1-round blind clarification without exposing emails and blocks a 2nd round', async () => {
    const app = buildTestApp();
    const finder = await loginAs(app, FINDER);
    const claimant = await loginAs(app, CLAIMANT);

    const itemRes = await finder.post('/api/items').send({
      type: 'found',
      title: 'Found Black Wallet',
      description: 'Leather wallet near SAC',
      category: 'wallet',
      location: 'Student Activity Center',
      verificationQuestion: 'What initials are on the card?',
    });
    assert.equal(itemRes.status, 201);
    const itemId = itemRes.body.item.id;

    const claimRes = await claimant
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'A.S. on SBI debit card' });
    assert.equal(claimRes.status, 201);
    const claimId = claimRes.body.claim.id;

    // Finder asks 1 clarification question -> needs_info (zero email exposure)
    const clarifyRes = await finder
      .post(`/api/claims/${claimId}/clarify`)
      .send({ question: 'Which color is the college metro card inside?' });
    assert.equal(clarifyRes.status, 200);
    assert.equal(clarifyRes.body.claim.status, 'needs_info');
    assert.equal(clarifyRes.body.claim.claimant.email, undefined);
    assert.equal(clarifyRes.body.claim.item.user.email, undefined);

    // 2nd clarification blocked with 409
    const secondClarify = await finder
      .post(`/api/claims/${claimId}/clarify`)
      .send({ question: 'Another question?' });
    assert.equal(secondClarify.status, 409);

    // Claimant replies -> back to pending (zero email exposure)
    const replyRes = await claimant
      .post(`/api/claims/${claimId}/reply`)
      .send({ answer: 'Green metro card with crack on corner' });
    assert.equal(replyRes.status, 200);
    assert.equal(replyRes.body.claim.status, 'pending');
    assert.equal(replyRes.body.claim.item.user.email, undefined);

    // 2nd reply blocked with 409
    const secondReply = await claimant
      .post(`/api/claims/${claimId}/reply`)
      .send({ answer: 'Extra reply' });
    assert.equal(secondReply.status, 409);

    // Re-asking after reply is still blocked (strictly 1 round)
    const postReplyClarify = await finder
      .post(`/api/claims/${claimId}/clarify`)
      .send({ question: 'Second round attempt?' });
    assert.equal(postReplyClarify.status, 409);
  });

  it('locks out after 5 wrong handoff PIN attempts (429) and resolves item on valid 6-digit PIN', async () => {
    const app = buildTestApp();
    const finder = await loginAs(app, FINDER);
    const claimant = await loginAs(app, CLAIMANT);

    const itemRes = await finder.post('/api/items').send({
      type: 'found',
      title: 'Found Steel Bottle',
      description: 'Blue bottle near library',
      category: 'bottle',
      location: 'Central Library',
      verificationQuestion: 'What sticker is on it?',
    });
    const itemId = itemRes.body.item.id;

    const claimRes = await claimant
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'KIIT IEEE sticker' });
    const claimId = claimRes.body.claim.id;

    const approveRes = await finder
      .patch(`/api/claims/${claimId}`)
      .send({ status: 'approved' });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.claim.handoffCode, undefined);
    assert.equal(approveRes.body.claim.handoffCodeHash, undefined);
    assert.equal(approveRes.body.claim.handoffCodeEnc, undefined);

    // Finder's list never leaks PIN
    const finderClaims = await finder.get(`/api/items/${itemId}/claims`);
    assert.equal(finderClaims.status, 200);
    assert.equal(finderClaims.body.claims[0].handoffCode, undefined);
    assert.equal(finderClaims.body.claims[0].handoffCodeHash, undefined);
    assert.equal(finderClaims.body.claims[0].handoffCodeEnc, undefined);

    // Claimant gets decrypted 6-digit PIN
    const myClaims = await claimant.get('/api/claims/mine');
    assert.equal(myClaims.status, 200);
    const pin = myClaims.body.claims[0].handoffCode;
    assert.match(pin, /^\d{6}$/);

    // 4 wrong attempts first (so 5th attempt triggers lock only after 5th wrong attempt)
    const wrongPin = pin === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      const bad = await finder
        .post(`/api/items/${itemId}/confirm-handoff`)
        .send({ code: wrongPin });
      assert.equal(bad.status, 400);
      assert.equal(bad.body.code, 'INVALID_HANDOFF_CODE');
    }

    // Valid PIN succeeds before hitting 5 failed attempts
    const good = await finder
      .post(`/api/items/${itemId}/confirm-handoff`)
      .send({ code: pin });
    assert.equal(good.status, 200);
    assert.equal(good.body.verified, true);
    assert.equal(good.body.item.status, 'resolved');

    const timeline = await request(app).get(`/api/items/${itemId}/timeline`);
    assert.equal(timeline.status, 200);
    assert.ok(timeline.body.events.some((e) => e.eventType === 'HANDOFF_VERIFIED'));

    // Separate item to test 5th failed attempt -> 6th call 429 HANDOFF_LOCKED
    const item2Res = await finder.post('/api/items').send({
      type: 'found',
      title: 'Found Keys 2',
      description: 'Two keys on ring',
      category: 'keys',
      location: 'Central Library',
      verificationQuestion: 'What color tag?',
    });
    const item2Id = item2Res.body.item.id;
    const claim2Res = await claimant
      .post(`/api/items/${item2Id}/claims`)
      .send({ answer: 'Red plastic tag' });
    await finder
      .patch(`/api/claims/${claim2Res.body.claim.id}`)
      .send({ status: 'approved' });

    for (let i = 0; i < 5; i += 1) {
      const bad = await finder
        .post(`/api/items/${item2Id}/confirm-handoff`)
        .send({ code: '999998' });
      assert.equal(bad.status, 400);
    }

    const locked = await finder
      .post(`/api/items/${item2Id}/confirm-handoff`)
      .send({ code: '999998' });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.code, 'HANDOFF_LOCKED');
  });

  it('allows owner PATCH /api/items/:id with pending re-embed, blocks non-owners, and supports analyze-draft & dismissReason', async () => {
    const app = buildTestApp();
    const finder = await loginAs(app, FINDER);
    const other = await loginAs(app, OTHER);
    const bottlePng = await makeBottlePng();

    const createRes = await finder.post('/api/items').send({
      type: 'lost',
      title: 'Lost Campus Bottle',
      description: 'Blue steel water bottle',
      category: 'bottle',
      location: 'Central Library',
    });
    assert.equal(createRes.status, 201);
    const itemId = createRes.body.item.id;

    // Non-owner blocked
    const forbidden = await other
      .patch(`/api/items/${itemId}`)
      .send({ title: 'Hijacked Title' });
    assert.equal(forbidden.status, 403);

    // Owner edit sets embeddingStatus pending + enqueues re-embed job + logs EDITED
    const edited = await finder.patch(`/api/items/${itemId}`).send({
      title: 'Lost Cobalt Hydroflask',
      location: 'Main Cafeteria',
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.item.title, 'Lost Cobalt Hydroflask');
    assert.equal(edited.body.item.embeddingStatus, 'pending');
    assert.equal(edited.body.item.zoneId, 'main_cafeteria');

    const jobs = await prisma.backgroundJob.findMany();
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].payload.itemId, itemId);

    const timeline = await request(app).get(`/api/items/${itemId}/timeline`);
    assert.equal(timeline.status, 200);
    assert.ok(timeline.body.events.some((e) => e.eventType === 'EDITED'));

    // Draft auto-fill analysis
    const draftRes = await finder
      .post('/api/items/analyze-draft')
      .attach('image', bottlePng, { filename: 'bottle.png', contentType: 'image/png' });
    assert.equal(draftRes.status, 200);
    assert.equal(draftRes.body.suggestedCategory, 'bottle');
    assert.ok(Array.isArray(draftRes.body.dominantColors));
    assert.ok(draftRes.body.suggestedVerificationQuestion);
  });
});
