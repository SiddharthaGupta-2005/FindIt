import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createItemWithEmbedding } from '../src/repositories/item.repository.js';
import { findHybridCandidates } from '../src/repositories/match.repository.js';
import { l2Normalize } from '../src/services/embedding.service.js';
import { createJobWorker } from '../src/services/jobWorker.service.js';
import { createMatchingService } from '../src/services/matching.service.js';

const envPath = fileURLToPath(new URL('../.env.test', import.meta.url));
dotenv.config({ path: envPath, override: true });

const baseEnv = loadEnv(process.env);
const env = { ...baseEnv, MATCH_SIMILARITY_THRESHOLD: 0.55 };
const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
});

function basisVector(index, extra = []) {
  const vec = new Array(512).fill(0);
  vec[index % 512] = 1;
  for (const [idx, weight] of extra) {
    vec[idx % 512] = weight;
  }
  return l2Normalize(vec);
}

async function makeSolidPng(r, g, b) {
  return sharp({
    create: {
      width: 32,
      height: 32,
      channels: 3,
      background: { r, g, b },
    },
  })
    .png()
    .toBuffer();
}

const USER_A = {
  sub: 'rrf-user-a',
  email: 'alice.rrf@kiit.ac.in',
  email_verified: true,
  name: 'Alice RRF',
  picture: null,
};

const USER_B = {
  sub: 'rrf-user-b',
  email: 'bob.rrf@kiit.ac.in',
  email_verified: true,
  name: 'Bob RRF',
  picture: null,
};

const PROFILES = {
  [`tok-${USER_A.sub}`]: USER_A,
  [`tok-${USER_B.sub}`]: USER_B,
};

function createTestApp({ embeddingService, jobWorker = null, syncJobs = true }) {
  return createApp({
    prisma,
    verifyGoogleToken: async (tok) => PROFILES[tok],
    imageUploader: {
      async uploadImageBuffer() {
        return {
          imageUrl: 'https://example.com/rrf.png',
          imagePublicId: 'findit/items/rrf',
        };
      },
      async deleteImage() {
        return { result: 'ok' };
      },
    },
    embeddingService,
    jobWorker,
    syncJobs,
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
  await prisma.itemEvent.deleteMany();
  await prisma.match.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
});

after(async () => {
  await prisma.claim.deleteMany();
  await prisma.itemEvent.deleteMany();
  await prisma.match.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('4-Signal RRF Hybrid Matching', () => {
  it('matches text-only Lost item with photo Found item via text_embedding + lexical RRF and hides emails', async () => {
    const redPng = await makeSolidPng(210, 30, 30);
    const embeddingService = {
      async embedImageBuffer() {
        return basisVector(50);
      },
      async embedText() {
        return basisVector(12);
      },
    };

    const matchingService = createMatchingService({
      prisma,
      emailService: null,
      env,
    });
    const worker = createJobWorker({
      prisma,
      env,
      embeddingService,
      matchingService,
      fetchFn: async () => ({
        ok: true,
        headers: { get: () => 'image/png' },
        arrayBuffer: async () => redPng,
      }),
    });

    const app = createTestApp({
      embeddingService,
      jobWorker: worker,
      syncJobs: false,
    });
    const { agent: alice } = await loginAs(app, USER_A);
    const { agent: bob } = await loginAs(app, USER_B);

    const lostRes = await alice.post('/api/items').send({
      type: 'lost',
      title: 'Red Hydroflask Water Bottle',
      description: 'Red insulated metal bottle lost near Central Library',
      category: 'bottle',
      location: 'Central Library',
      zoneId: 'central_library',
    });
    assert.equal(lostRes.status, 201);

    const foundRes = await bob
      .post('/api/items')
      .field('type', 'found')
      .field('title', 'Found Red Hydroflask Bottle')
      .field('description', 'Red metal water bottle found by reading hall')
      .field('category', 'bottle')
      .field('location', 'Central Library')
      .field('zoneId', 'central_library')
      .field('verificationQuestion', 'What sticker is on the bottom?')
      .attach('image', redPng, { filename: 'red.png', contentType: 'image/png' });
    assert.equal(foundRes.status, 201);

    await worker.drain();

    const matchesRes = await alice.get('/api/matches');
    assert.equal(matchesRes.status, 200);
    assert.equal(matchesRes.body.matches.length, 1);

    const match = matchesRes.body.matches[0];
    assert.equal(match.confidenceTier, 'strong');
    assert.ok(Array.isArray(match.matchReasons));
    assert.ok(match.matchReasons.some((r) => r.code === 'text' || r.code === 'lexical'));
    assert.ok(match.matchReasons.some((r) => r.code === 'zone'));
    assert.equal(match.lostItem.user.email, undefined);
    assert.equal(match.foundItem.user.email, undefined);

    const events = await prisma.itemEvent.findMany({
      where: { eventType: 'MATCH_SUGGESTED' },
    });
    assert.ok(events.length >= 1);
  });

  it('penalizes conflicting CIELAB color distractors and ranks matching-color item first', async () => {
    const redSig = [{ lab: [48, 68, 45], hex: '#c82323', name: 'red', weight: 1 }];
    const blueSig = [{ lab: [36, 15, -62], hex: '#1d4ed8', name: 'blue', weight: 1 }];

    const alice = await prisma.user.create({
      data: { googleSub: USER_A.sub, email: USER_A.email, name: USER_A.name },
    });
    const bob = await prisma.user.create({
      data: { googleSub: USER_B.sub, email: USER_B.email, name: USER_B.name },
    });

    const lostRed = await createItemWithEmbedding(
      prisma,
      {
        userId: alice.id,
        type: 'lost',
        title: 'Lost Insulated Bottle',
        description: 'Matte insulated flask',
        category: 'bottle',
        location: 'Central Library',
        zoneId: 'central_library',
        colorSignature: redSig,
        embeddingStatus: 'ready',
      },
      {
        imageEmbedding: basisVector(1),
        textEmbedding: basisVector(2),
        embedding: basisVector(1),
      }
    );

    const foundBlueWrongColor = await createItemWithEmbedding(
      prisma,
      {
        userId: bob.id,
        type: 'found',
        title: 'Found Insulated Bottle',
        description: 'Matte insulated flask found',
        category: 'bottle',
        location: 'Hostel South',
        zoneId: 'hostel_south',
        colorSignature: blueSig,
        verificationQuestion: 'Any dents?',
        embeddingStatus: 'ready',
      },
      {
        imageEmbedding: basisVector(1, [[3, 0.25]]),
        textEmbedding: basisVector(2, [[4, 0.25]]),
        embedding: basisVector(1, [[3, 0.25]]),
      }
    );

    const foundRedMatch = await createItemWithEmbedding(
      prisma,
      {
        userId: bob.id,
        type: 'found',
        title: 'Found Red Bottle',
        description: 'Matte red insulated flask',
        category: 'bottle',
        location: 'Central Library',
        zoneId: 'central_library',
        colorSignature: redSig,
        verificationQuestion: 'Any stickers?',
        embeddingStatus: 'ready',
      },
      {
        imageEmbedding: basisVector(1, [[3, 0.4]]),
        textEmbedding: basisVector(2, [[4, 0.4]]),
        embedding: basisVector(1, [[3, 0.4]]),
      }
    );

    const { candidates } = await findHybridCandidates(prisma, {
      itemId: lostRed.id,
      threshold: 0.55,
      limit: 10,
    });

    assert.ok(candidates.length >= 1);
    assert.equal(candidates[0].candidateId, foundRedMatch.id);
    assert.ok(candidates[0].matchReasons.some((r) => r.code === 'color'));

    const wrongCandidate = candidates.find((c) => c.candidateId === foundBlueWrongColor.id);
    if (wrongCandidate) {
      assert.ok(wrongCandidate.similarityScore < candidates[0].similarityScore - 0.15);
      assert.ok(wrongCandidate.matchReasons.some((r) => r.code === 'color_conflict'));
    }
  });
});
