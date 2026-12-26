import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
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

function basisVector(index) {
  const vec = new Array(512).fill(0);
  vec[index] = 1;
  return vec;
}

function nearVector(index, noise = 0.05) {
  const vec = new Array(512).fill(0);
  vec[index] = 1;
  vec[(index + 1) % 512] = noise;
  return l2Normalize(vec);
}

function createSpies(textVectorMap = {}) {
  const emails = {
    match: [],
    newClaim: [],
    approved: [],
    rejected: [],
  };

  const emailService = {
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
  };

  const imageUploader = {
    async uploadImageBuffer() {
      return {
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/findit/items/m.png',
        imagePublicId: 'findit/items/m',
      };
    },
    async deleteImage() {
      return { result: 'ok' };
    },
  };

  const embeddingService = {
    async embedImageBuffer() {
      return basisVector(0);
    },
    async embedText(text) {
      for (const [needle, vec] of Object.entries(textVectorMap)) {
        if (text.includes(needle)) {
          return vec;
        }
      }
      return basisVector(0);
    },
  };

  return { emails, emailService, imageUploader, embeddingService };
}

function buildApp({ spies, profiles }) {
  return createApp({
    prisma,
    verifyGoogleToken: async (idToken) => {
      const profile = profiles[idToken];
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

const USER_A = {
  sub: 'match-user-a',
  email: 'alice.match@kiit.ac.in',
  email_verified: true,
  name: 'Alice Match',
  picture: 'https://example.com/a.png',
};

const USER_B = {
  sub: 'match-user-b',
  email: 'bob.match@kiit.ac.in',
  email_verified: true,
  name: 'Bob Match',
  picture: 'https://example.com/b.png',
};

const USER_C = {
  sub: 'match-user-c',
  email: 'carol.match@kiit.ac.in',
  email_verified: true,
  name: 'Carol Match',
  picture: null,
};

const PROFILES = {
  [`tok-${USER_A.sub}`]: USER_A,
  [`tok-${USER_B.sub}`]: USER_B,
  [`tok-${USER_C.sub}`]: USER_C,
};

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

describe('Matching endpoints and pgvector engine', () => {
  it('auto-matches opposite-type items with similarity >= 0.99 and sends private match emails', async () => {
    const spies = createSpies({
      'AirPods': basisVector(0),
      'Earbuds': nearVector(0, 0.05),
    });
    const app = buildApp({ spies, profiles: PROFILES });
    const { agent: alice } = await loginAs(app, USER_A);
    const { agent: bob } = await loginAs(app, USER_B);

    const lostRes = await alice.post('/api/items').send({
      type: 'lost',
      title: 'White AirPods Case',
      description: 'Lost my white wireless charging case',
      category: 'electronics',
      location: 'Central Library',
    });
    assert.equal(lostRes.status, 201);
    assert.equal(spies.emails.match.length, 0);

    const foundRes = await bob.post('/api/items').send({
      type: 'found',
      title: 'White Earbuds Case',
      description: 'Found white charging case near exit',
      category: 'electronics',
      location: 'Central Library',
      verificationQuestion: 'What initials are scratched inside?',
    });
    assert.equal(foundRes.status, 201);

    const matches = await prisma.match.findMany();
    assert.equal(matches.length, 1);
    assert.ok(matches[0].similarityScore >= 0.99);
    assert.ok(matches[0].notifiedAt !== null);

    // Both owners notified without leaking the other user's email
    assert.equal(spies.emails.match.length, 2);
    const aliceMail = spies.emails.match.find((m) => m.toEmail === USER_A.email);
    const bobMail = spies.emails.match.find((m) => m.toEmail === USER_B.email);
    assert.ok(aliceMail);
    assert.ok(bobMail);
    assert.equal(aliceMail.matchedItem.user.email, USER_B.email); // internal ref only
    assert.equal(bobMail.matchedItem.user.email, USER_A.email); // internal ref only

    // Verify public match endpoints never expose emails
    const aliceMatches = await alice.get('/api/matches');
    assert.equal(aliceMatches.status, 200);
    assert.equal(aliceMatches.body.matches.length, 1);
    assert.equal(aliceMatches.body.matches[0].lostItem.user.email, undefined);
    assert.equal(aliceMatches.body.matches[0].foundItem.user.email, undefined);
    assert.equal(aliceMatches.body.matches[0].lostItem.user.googleSub, undefined);
    assert.equal(aliceMatches.body.matches[0].foundItem.user.googleSub, undefined);

    // Matched items are automatically hidden from the default open public feed
    const publicFeed = await request(app).get('/api/items');
    assert.equal(publicFeed.status, 200);
    assert.equal(publicFeed.body.items.length, 0);

    // Re-running email service itself produces output with zero counterpart email
    const { createEmailService } = await import('../src/services/email.service.js');
    const jsonEmailSvc = createEmailService({ ...env, SMTP_HOST: '' });
    const sent = await jsonEmailSvc.sendMatchNotification({
      toEmail: USER_A.email,
      recipientName: USER_A.name,
      ownItem: lostRes.body.item,
      matchedItem: foundRes.body.item,
      similarityScore: matches[0].similarityScore,
    });
    assert.ok(sent?.message);
    assert.ok(!sent.message.includes(USER_B.email));
  });

  it('does not match orthogonal vectors, same-type items, or same-owner items', async () => {
    const spies = createSpies({
      'Orthogonal': basisVector(10),
      'SameTypeA': basisVector(20),
      'SameTypeB': basisVector(20),
      'SelfLost': basisVector(30),
      'SelfFound': basisVector(30),
      'BaseLost': basisVector(0),
    });
    const app = buildApp({ spies, profiles: PROFILES });
    const { agent: alice } = await loginAs(app, USER_A);
    const { agent: bob } = await loginAs(app, USER_B);

    // Base lost item with basisVector(0)
    await alice.post('/api/items').send({
      type: 'lost',
      title: 'BaseLost Backpack',
      description: 'Dark blue backpack near cafe',
      category: 'bag',
      location: 'Cafe',
    });

    // Orthogonal found item with basisVector(10) -> similarity = 0 < 0.72
    await bob.post('/api/items').send({
      type: 'found',
      title: 'Orthogonal Umbrella',
      description: 'Yellow umbrella found outside',
      category: 'other',
      location: 'Gate 1',
      verificationQuestion: 'What color is the handle?',
    });

    // Same-type found items with identical vector(20)
    await alice.post('/api/items').send({
      type: 'found',
      title: 'SameTypeA Bottle',
      description: 'Metal bottle found on bench',
      category: 'bottle',
      location: 'Park',
      verificationQuestion: 'What brand is printed?',
    });
    await bob.post('/api/items').send({
      type: 'found',
      title: 'SameTypeB Bottle',
      description: 'Metal bottle found on bench',
      category: 'bottle',
      location: 'Park',
      verificationQuestion: 'What brand is printed?',
    });

    // Same-owner opposite-type items with identical vector(30)
    await alice.post('/api/items').send({
      type: 'lost',
      title: 'SelfLost Keys',
      description: 'Three brass keys on ring',
      category: 'keys',
      location: 'Hostel',
    });
    await alice.post('/api/items').send({
      type: 'found',
      title: 'SelfFound Keys',
      description: 'Three brass keys on ring',
      category: 'keys',
      location: 'Hostel',
      verificationQuestion: 'What tag is attached?',
    });

    assert.equal(await prisma.match.count(), 0);
    assert.equal(spies.emails.match.length, 0);
  });

  it('enforces ownership on GET /api/items/:id/matches and PATCH /api/matches/:id dismiss flow', async () => {
    const spies = createSpies({
      'Wallet': basisVector(5),
    });
    const app = buildApp({ spies, profiles: PROFILES });
    const { agent: alice } = await loginAs(app, USER_A);
    const { agent: bob } = await loginAs(app, USER_B);
    const { agent: carol } = await loginAs(app, USER_C);

    const lostRes = await alice.post('/api/items').send({
      type: 'lost',
      title: 'Leather Wallet Lost',
      description: 'Brown leather wallet with cards',
      category: 'wallet',
      location: 'Food Court',
    });
    const foundRes = await bob.post('/api/items').send({
      type: 'found',
      title: 'Leather Wallet Found',
      description: 'Brown leather wallet found under table',
      category: 'wallet',
      location: 'Food Court',
      verificationQuestion: 'What bank card is inside?',
    });

    assert.equal(lostRes.status, 201);
    assert.equal(foundRes.status, 201);

    // Non-owner forbidden
    const forbiddenList = await carol.get(`/api/items/${lostRes.body.item.id}/matches`);
    assert.equal(forbiddenList.status, 403);

    // Owner sees match without emails
    const ownerList = await alice.get(`/api/items/${lostRes.body.item.id}/matches`);
    assert.equal(ownerList.status, 200);
    assert.equal(ownerList.body.matches.length, 1);
    const matchId = ownerList.body.matches[0].id;
    assert.equal(ownerList.body.matches[0].lostItem.user.email, undefined);
    assert.equal(ownerList.body.matches[0].foundItem.user.email, undefined);

    // Non-participant cannot dismiss
    const forbiddenDismiss = await carol
      .patch(`/api/matches/${matchId}`)
      .send({ status: 'dismissed' });
    assert.equal(forbiddenDismiss.status, 403);

    // Participant dismisses match -> hidden from GET /api/matches
    const dismissed = await alice
      .patch(`/api/matches/${matchId}`)
      .send({ status: 'dismissed' });
    assert.equal(dismissed.status, 200);
    assert.equal(dismissed.body.match.status, 'dismissed');

    const aliceAfter = await alice.get('/api/matches');
    assert.equal(aliceAfter.status, 200);
    assert.equal(aliceAfter.body.matches.length, 0);

    const bobAfter = await bob.get('/api/matches');
    assert.equal(bobAfter.status, 200);
    assert.equal(bobAfter.body.matches.length, 0);

    // Dismissed match items return to the open public feed
    const feedAfterDismiss = await request(app).get('/api/items');
    assert.equal(feedAfterDismiss.status, 200);
    assert.equal(feedAfterDismiss.body.items.length, 2);
  });

  it('links lostItemId directly on POST /api/items (found) even with orthogonal vectors and allows resolving lost items', async () => {
    const spies = createSpies({
      'OwnerLost': basisVector(40),
      'FinderFound': basisVector(41),
    });
    const app = buildApp({ spies, profiles: PROFILES });
    const { agent: alice } = await loginAs(app, USER_A);
    const { agent: bob } = await loginAs(app, USER_B);

    const lostRes = await alice.post('/api/items').send({
      type: 'lost',
      title: 'OwnerLost Earphones',
      description: 'Black USB-C wired earphones',
      category: 'electronics',
      location: 'Campus 25',
    });
    assert.equal(lostRes.status, 201);

    const foundRes = await bob.post('/api/items').send({
      type: 'found',
      title: 'FinderFound Item',
      description: 'Found the earphones you posted',
      category: 'electronics',
      location: 'Campus 25',
      verificationQuestion: 'Is the logo erased?',
      lostItemId: lostRes.body.item.id,
    });
    assert.equal(foundRes.status, 201);

    // Direct link created a match and removed both from the default open feed
    const matches = await prisma.match.findMany();
    assert.equal(matches.length, 1);
    assert.equal(matches[0].lostItemId, lostRes.body.item.id);
    assert.equal(matches[0].foundItemId, foundRes.body.item.id);

    const feed = await request(app).get('/api/items');
    assert.equal(feed.body.items.length, 0);

    // Owner can also resolve an open lost item directly
    const resolved = await alice.patch(`/api/items/${lostRes.body.item.id}/resolve`);
    assert.equal(resolved.status, 200);
    assert.equal(resolved.body.item.status, 'resolved');
  });
});
