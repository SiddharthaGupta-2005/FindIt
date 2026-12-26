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

const env = loadEnv(process.env);
const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
});

function unitVec(idx) {
  const v = new Array(512).fill(0);
  v[idx] = 1;
  return v;
}

function createSpies() {
  const emails = {
    match: [],
    newClaim: [],
    approved: [],
    rejected: [],
  };

  let vecIdx = 0;

  return {
    emails,
    emailService: {
      async sendMatchNotification(payload) {
        emails.match.push(payload);
      },
      async sendNewClaimNotification(payload) {
        emails.newClaim.push(payload);
      },
      async sendClaimApprovedNotification(payload) {
        emails.approved.push(payload);
      },
      async sendClaimRejectedNotification(payload) {
        emails.rejected.push(payload);
      },
    },
    imageUploader: {
      async uploadImageBuffer() {
        return {
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/findit/items/c.png',
          imagePublicId: 'findit/items/c',
        };
      },
      async deleteImage() {
        return { result: 'ok' };
      },
    },
    embeddingService: {
      async embedImageBuffer() {
        vecIdx += 1;
        return unitVec(vecIdx % 512);
      },
      async embedText() {
        vecIdx += 1;
        return unitVec(vecIdx % 512);
      },
    },
  };
}

const FINDER = {
  sub: 'claim-finder',
  email: 'finder@kiit.ac.in',
  email_verified: true,
  name: 'Finder User',
  picture: null,
};

const CLAIMANT_A = {
  sub: 'claim-a',
  email: 'claimant.a@kiit.ac.in',
  email_verified: true,
  name: 'Claimant Alpha',
  picture: null,
};

const CLAIMANT_B = {
  sub: 'claim-b',
  email: 'claimant.b@kiit.ac.in',
  email_verified: true,
  name: 'Claimant Beta',
  picture: null,
};

const PROFILES = {
  [`tok-${FINDER.sub}`]: FINDER,
  [`tok-${CLAIMANT_A.sub}`]: CLAIMANT_A,
  [`tok-${CLAIMANT_B.sub}`]: CLAIMANT_B,
};

function buildApp(spies) {
  return createApp({
    prisma,
    verifyGoogleToken: async (idToken) => {
      const profile = PROFILES[idToken];
      if (!profile) throw new Error(`Unknown token: ${idToken}`);
      return profile;
    },
    imageUploader: spies.imageUploader,
    embeddingService: spies.embeddingService,
    emailService: spies.emailService,
    env,
  });
}

async function loginAs(app, profile) {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/google')
    .send({ idToken: `tok-${profile.sub}` });
  assert.equal(res.status, 200);
  return { agent, user: res.body.user };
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

describe('Claims workflow and privacy gate', () => {
  it('validates claim targets (rejects lost items, self-claims, and duplicates)', async () => {
    const spies = createSpies();
    const app = buildApp(spies);
    const { agent: finder } = await loginAs(app, FINDER);
    const { agent: claimantA } = await loginAs(app, CLAIMANT_A);

    const lostRes = await finder.post('/api/items').send({
      type: 'lost',
      title: 'Lost Watch',
      description: 'Silver analog watch lost in lab',
      category: 'other',
      location: 'Lab 2',
    });
    assert.equal(lostRes.status, 201);

    const claimOnLost = await claimantA
      .post(`/api/items/${lostRes.body.item.id}/claims`)
      .send({ answer: 'Casio engraving' });
    assert.equal(claimOnLost.status, 400);
    assert.equal(claimOnLost.body.code, 'CLAIMS_FOUND_ONLY');

    const foundRes = await finder.post('/api/items').send({
      type: 'found',
      title: 'Found Watch',
      description: 'Silver analog watch found in lab',
      category: 'other',
      location: 'Lab 2',
      verificationQuestion: 'What engraving is on the back?',
    });
    assert.equal(foundRes.status, 201);

    const selfClaim = await finder
      .post(`/api/items/${foundRes.body.item.id}/claims`)
      .send({ answer: 'My own engraving' });
    assert.equal(selfClaim.status, 400);
    assert.equal(selfClaim.body.code, 'SELF_CLAIM_FORBIDDEN');

    const firstClaim = await claimantA
      .post(`/api/items/${foundRes.body.item.id}/claims`)
      .send({ answer: 'Blue dragon sticker' });
    assert.equal(firstClaim.status, 201);
    assert.equal(firstClaim.body.claim.status, 'pending');
    assert.equal(firstClaim.body.claim.claimant.email, undefined);
    assert.equal(spies.emails.newClaim.length, 1);
    assert.equal(spies.emails.newClaim[0].toEmail, FINDER.email);

    const duplicate = await claimantA
      .post(`/api/items/${foundRes.body.item.id}/claims`)
      .send({ answer: 'Duplicate attempt' });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, 'DUPLICATE_CLAIM');
  });

  it('enforces privacy gate on pending/rejected claims and finder-only access', async () => {
    const spies = createSpies();
    const app = buildApp(spies);
    const { agent: finder } = await loginAs(app, FINDER);
    const { agent: claimantA } = await loginAs(app, CLAIMANT_A);
    const { agent: claimantB } = await loginAs(app, CLAIMANT_B);

    const foundRes = await finder.post('/api/items').send({
      type: 'found',
      title: 'Found Bottle',
      description: 'Black insulated bottle near gate',
      category: 'bottle',
      location: 'Gate 2',
      verificationQuestion: 'What name is on the bottom?',
    });
    const itemId = foundRes.body.item.id;

    const claimRes = await claimantA
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'Wrong guess' });
    assert.equal(claimRes.status, 201);
    const claimId = claimRes.body.claim.id;

    // Non-finder cannot view claims or review
    assert.equal((await claimantB.get(`/api/items/${itemId}/claims`)).status, 403);
    assert.equal(
      (await claimantB.patch(`/api/claims/${claimId}`).send({ status: 'approved' })).status,
      403
    );

    // Finder sees pending claim WITHOUT email
    const finderPending = await finder.get(`/api/items/${itemId}/claims`);
    assert.equal(finderPending.status, 200);
    assert.equal(finderPending.body.claims[0].claimant.email, undefined);

    // Claimant sees pending claim WITHOUT finder email
    const myPending = await claimantA.get('/api/claims/mine');
    assert.equal(myPending.status, 200);
    assert.equal(myPending.body.claims[0].item.user.email, undefined);

    // Reject claim -> emails remain hidden and rejected notification fires
    const rejected = await finder
      .patch(`/api/claims/${claimId}`)
      .send({ status: 'rejected' });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.claim.status, 'rejected');
    assert.equal(rejected.body.claim.claimant.email, undefined);
    assert.equal(spies.emails.rejected.length, 1);
    assert.equal(spies.emails.rejected[0].toEmail, CLAIMANT_A.email);

    const myRejected = await claimantA.get('/api/claims/mine');
    assert.equal(myRejected.body.claims[0].item.user.email, undefined);
  });

  it('atomically approves one claim, rejects others, unlocks mutual emails, and resolves item', async () => {
    const spies = createSpies();
    const app = buildApp(spies);
    const { agent: finder } = await loginAs(app, FINDER);
    const { agent: claimantA } = await loginAs(app, CLAIMANT_A);
    const { agent: claimantB } = await loginAs(app, CLAIMANT_B);

    const foundRes = await finder.post('/api/items').send({
      type: 'found',
      title: 'Found Laptop Charger',
      description: '65W USB-C charger found in auditorium',
      category: 'electronics',
      location: 'Auditorium',
      verificationQuestion: 'What color tape is on the plug?',
    });
    const itemId = foundRes.body.item.id;

    const claimARes = await claimantA
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'Neon green tape' });
    const claimBRes = await claimantB
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'Red tape' });

    const claimAId = claimARes.body.claim.id;
    const claimBId = claimBRes.body.claim.id;

    // Approve Claim A
    const approveRes = await finder
      .patch(`/api/claims/${claimAId}`)
      .send({ status: 'approved' });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.claim.status, 'approved');
    assert.equal(approveRes.body.claim.claimant.email, CLAIMANT_A.email);

    // Item status is now 'claimed' and blocks new claims
    const itemAfter = await prisma.item.findUnique({ where: { id: itemId } });
    assert.equal(itemAfter.status, 'claimed');

    // Claim B was auto-rejected
    const claimBAfter = await prisma.claim.findUnique({ where: { id: claimBId } });
    assert.equal(claimBAfter.status, 'rejected');

    // Mutual emails unlocked only for approved Claim A
    const finderClaims = await finder.get(`/api/items/${itemId}/claims`);
    const foundA = finderClaims.body.claims.find((c) => c.id === claimAId);
    const foundB = finderClaims.body.claims.find((c) => c.id === claimBId);
    assert.equal(foundA.claimant.email, CLAIMANT_A.email);
    assert.equal(foundB.claimant.email, undefined);

    const myClaimsA = await claimantA.get('/api/claims/mine');
    assert.equal(myClaimsA.body.claims[0].item.user.email, FINDER.email);

    const myClaimsB = await claimantB.get('/api/claims/mine');
    assert.equal(myClaimsB.body.claims[0].item.user.email, undefined);

    // Approved + auto-rejected notifications dispatched
    assert.equal(spies.emails.approved.length, 1);
    assert.equal(spies.emails.approved[0].claimant.email, CLAIMANT_A.email);
    assert.equal(spies.emails.approved[0].finder.email, FINDER.email);
    assert.equal(spies.emails.rejected.length, 1);
    assert.equal(spies.emails.rejected[0].toEmail, CLAIMANT_B.email);

    // Non-owner cannot resolve item
    const forbiddenResolve = await claimantA.patch(`/api/items/${itemId}/resolve`);
    assert.equal(forbiddenResolve.status, 403);

    // Owner resolves item: claimed -> resolved
    const resolved = await finder.patch(`/api/items/${itemId}/resolve`);
    assert.equal(resolved.status, 200);
    assert.equal(resolved.body.item.status, 'resolved');

    // New claim on non-open item returns 409
    const lateClaim = await claimantB
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'Too late' });
    assert.equal(lateClaim.status, 409);
    assert.equal(lateClaim.body.code, 'ITEM_NOT_OPEN');
  });

  it('prevents double-approval under concurrent PATCH /api/claims/:id requests', async () => {
    const spies = createSpies();
    const app = buildApp(spies);
    const { agent: finder } = await loginAs(app, FINDER);
    const { agent: claimantA } = await loginAs(app, CLAIMANT_A);
    const { agent: claimantB } = await loginAs(app, CLAIMANT_B);

    const foundRes = await finder.post('/api/items').send({
      type: 'found',
      title: 'Found Keys Concurrent',
      description: 'Bike key found near parking lot',
      category: 'keys',
      location: 'Parking Lot',
      verificationQuestion: 'What charm is on the keyring?',
    });
    const itemId = foundRes.body.item.id;

    const claimARes = await claimantA
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'Star charm' });
    const claimBRes = await claimantB
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'Moon charm' });

    const [resA, resB] = await Promise.all([
      finder.patch(`/api/claims/${claimARes.body.claim.id}`).send({ status: 'approved' }),
      finder.patch(`/api/claims/${claimBRes.body.claim.id}`).send({ status: 'approved' }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);

    const approvedCount = await prisma.claim.count({
      where: { itemId, status: 'approved' },
    });
    assert.equal(approvedCount, 1);
  });

  it('approving Claimant A confirms Claimant A match and dismisses Claimant B competing match', async () => {
    const spies = createSpies();
    // Same unit vector for all posts so matches are created for both Claimant A and Claimant B
    spies.embeddingService.embedText = async () => unitVec(3);
    const app = buildApp(spies);
    const { agent: finder } = await loginAs(app, FINDER);
    const { agent: claimantA } = await loginAs(app, CLAIMANT_A);
    const { agent: claimantB } = await loginAs(app, CLAIMANT_B);

    const lostA = await claimantA.post('/api/items').send({
      type: 'lost',
      title: 'Claimant A Lost Charger',
      description: 'USB-C charger lost in library',
      category: 'electronics',
      location: 'Library',
    });
    const lostB = await claimantB.post('/api/items').send({
      type: 'lost',
      title: 'Claimant B Lost Charger',
      description: 'USB-C charger lost in library',
      category: 'electronics',
      location: 'Library',
    });
    const foundRes = await finder.post('/api/items').send({
      type: 'found',
      title: 'Found Charger Match Scope',
      description: 'USB-C charger found in library',
      category: 'electronics',
      location: 'Library',
      verificationQuestion: 'What sticker is on it?',
    });
    assert.equal(lostA.status, 201);
    assert.equal(lostB.status, 201);
    assert.equal(foundRes.status, 201);

    const foundId = foundRes.body.item.id;
    const claimA = await claimantA
      .post(`/api/items/${foundId}/claims`)
      .send({ answer: 'Blue star sticker' });
    assert.equal(claimA.status, 201);

    const approved = await finder
      .patch(`/api/claims/${claimA.body.claim.id}`)
      .send({ status: 'approved' });
    assert.equal(approved.status, 200);

    const matchA = await prisma.match.findUnique({
      where: {
        lostItemId_foundItemId: {
          lostItemId: lostA.body.item.id,
          foundItemId: foundId,
        },
      },
    });
    const matchB = await prisma.match.findUnique({
      where: {
        lostItemId_foundItemId: {
          lostItemId: lostB.body.item.id,
          foundItemId: foundId,
        },
      },
    });

    assert.equal(matchA.status, 'confirmed');
    assert.equal(matchB.status, 'dismissed');
  });

  it('caps verification-question retries at 3 attempts per user per item (429 CLAIM_ATTEMPTS_EXCEEDED)', async () => {
    const spies = createSpies();
    const app = buildApp(spies);
    const { agent: finder } = await loginAs(app, FINDER);
    const { agent: claimantA } = await loginAs(app, CLAIMANT_A);

    const foundRes = await finder.post('/api/items').send({
      type: 'found',
      title: 'Found ID Card Retry Cap',
      description: 'ID card found outside auditorium',
      category: 'id_card',
      location: 'Auditorium',
      verificationQuestion: 'What is the last 3 digits of roll number?',
    });
    const itemId = foundRes.body.item.id;

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const submitRes = await claimantA
        .post(`/api/items/${itemId}/claims`)
        .send({ answer: `Guess ${attempt}` });
      assert.equal(submitRes.status, 201);

      const rejectRes = await finder
        .patch(`/api/claims/${submitRes.body.claim.id}`)
        .send({ status: 'rejected' });
      assert.equal(rejectRes.status, 200);
    }

    const fourthRes = await claimantA
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'Guess 4' });
    assert.equal(fourthRes.status, 429);
    assert.equal(fourthRes.body.code, 'CLAIM_ATTEMPTS_EXCEEDED');
  });
});
