import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import {
  claimNextJob,
  enqueueJob,
  failJob,
  reclaimStaleJobs,
} from '../src/repositories/job.repository.js';
import { l2Normalize } from '../src/services/embedding.service.js';
import { createJobWorker } from '../src/services/jobWorker.service.js';
import { createMatchingService } from '../src/services/matching.service.js';

const envPath = fileURLToPath(new URL('../.env.test', import.meta.url));
dotenv.config({ path: envPath, override: true });

const env = loadEnv(process.env);
const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
});

async function makeTestPng() {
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

function basisVector(index) {
  const vec = new Array(512).fill(0);
  vec[index] = 1;
  return l2Normalize(vec);
}

const USER_ALICE = {
  sub: 'queue-user-alice',
  email: 'alice.queue@kiit.ac.in',
  email_verified: true,
  name: 'Alice Queue',
  picture: null,
};

beforeEach(async () => {
  await prisma.notification.deleteMany();
  await prisma.backgroundJob.deleteMany();
  await prisma.itemEvent.deleteMany();
  await prisma.match.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
});

after(async () => {
  await prisma.notification.deleteMany();
  await prisma.backgroundJob.deleteMany();
  await prisma.itemEvent.deleteMany();
  await prisma.match.deleteMany();
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Durable Postgres Queue & Job Worker', () => {
  it('returns 201 pending immediately on async POST /api/items and worker.drain() finishes embedding', async () => {
    const validPng = await makeTestPng();
    let embedCalls = 0;
    const embeddingService = {
      async embedImageBuffer() {
        embedCalls += 1;
        return basisVector(0);
      },
      async embedText() {
        embedCalls += 1;
        return basisVector(1);
      },
    };

    const imageUploader = {
      async uploadImageBuffer() {
        return {
          imageUrl: 'https://example.com/async-photo.png',
          imagePublicId: 'findit/items/async-photo',
        };
      },
      async deleteImage() {
        return { result: 'ok' };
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
        arrayBuffer: async () => validPng,
      }),
    });

    const app = createApp({
      prisma,
      verifyGoogleToken: async () => USER_ALICE,
      imageUploader,
      embeddingService,
      jobWorker: worker,
      syncJobs: false,
      env,
    });

    const agent = request.agent(app);
    await agent.post('/api/auth/google').send({ idToken: 'valid' });

    const res = await agent
      .post('/api/items')
      .field('type', 'found')
      .field('title', 'Found Blue Hydroflask')
      .field('description', 'Blue insulated bottle near Central Library')
      .field('category', 'bottle')
      .field('location', 'Central Library')
      .field('verificationQuestion', 'What sticker is on the cap?')
      .attach('image', validPng, { filename: 'bottle.png', contentType: 'image/png' });

    assert.equal(res.status, 201);
    assert.equal(res.body.item.embeddingStatus, 'pending');
    assert.equal(res.body.item.zoneId, 'central_library');

    await worker.drain();
    assert.ok(embedCalls >= 2);

    const updated = await prisma.item.findUnique({
      where: { id: res.body.item.id },
    });
    assert.equal(updated.embeddingStatus, 'ready');
    assert.ok(Array.isArray(updated.colorSignature));
    assert.ok(updated.colorSignature.length > 0);

    const vecRows = await prisma.$queryRaw`
      SELECT
        vector_dims(text_embedding) AS text_dims,
        vector_dims(image_embedding) AS image_dims
      FROM "items"
      WHERE id = ${res.body.item.id}::uuid
    `;
    assert.equal(Number(vecRows[0].text_dims), 512);
    assert.equal(Number(vecRows[0].image_dims), 512);

    const jobs = await prisma.backgroundJob.findMany();
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].status, 'completed');
  });

  it('retries failed jobs with backoff and moves to dead after 3 failures', async () => {
    const user = await prisma.user.create({
      data: {
        googleSub: USER_ALICE.sub,
        email: USER_ALICE.email,
        name: USER_ALICE.name,
      },
    });
    const item = await prisma.item.create({
      data: {
        userId: user.id,
        type: 'lost',
        title: 'Lost Keys',
        description: 'Keyring with red tag',
        category: 'keys',
        location: 'Central Library',
        embeddingStatus: 'pending',
      },
    });

    const job = await enqueueJob(prisma, {
      type: 'EMBED_AND_MATCH_ITEM',
      payload: { itemId: item.id },
      maxAttempts: 3,
    });

    // Attempt 1 fails -> status failed with future runAfter
    const claim1 = await claimNextJob(prisma, ['EMBED_AND_MATCH_ITEM']);
    assert.equal(claim1.id, job.id);
    assert.equal(claim1.attempts, 1);
    const failed1 = await failJob(prisma, job.id, new Error('Transient OOM'));
    assert.equal(failed1.status, 'failed');
    assert.ok(failed1.runAfter.getTime() > Date.now());

    // Make immediately runnable for attempt 2
    await prisma.backgroundJob.update({
      where: { id: job.id },
      data: { runAfter: new Date(Date.now() - 1000) },
    });
    const claim2 = await claimNextJob(prisma, ['EMBED_AND_MATCH_ITEM']);
    assert.equal(claim2.attempts, 2);
    const failed2 = await failJob(prisma, job.id, new Error('Transient OOM 2'));
    assert.equal(failed2.status, 'failed');

    // Attempt 3 fails -> dead
    await prisma.backgroundJob.update({
      where: { id: job.id },
      data: { runAfter: new Date(Date.now() - 1000) },
    });
    const claim3 = await claimNextJob(prisma, ['EMBED_AND_MATCH_ITEM']);
    assert.equal(claim3.attempts, 3);
    const deadJob = await failJob(prisma, job.id, new Error('Fatal OOM'));
    assert.equal(deadJob.status, 'dead');
    assert.equal(deadJob.lastError, 'Fatal OOM');
  });

  it('reclaimStaleJobs resets stuck processing jobs back to pending', async () => {
    const staleDate = new Date(Date.now() - 5 * 60 * 1000);
    const job = await prisma.backgroundJob.create({
      data: {
        type: 'EMBED_AND_MATCH_ITEM',
        payload: { itemId: '00000000-0000-0000-0000-000000000001' },
        status: 'processing',
        attempts: 1,
        lockedAt: staleDate,
      },
    });

    const reclaimedCount = await reclaimStaleJobs(prisma, 3);
    assert.equal(reclaimedCount, 1);

    const refreshed = await prisma.backgroundJob.findUnique({
      where: { id: job.id },
    });
    assert.equal(refreshed.status, 'pending');
    assert.equal(refreshed.lockedAt, null);
  });

  it('persists Notification rows for both matched users when worker runs without notificationService', async () => {
    const embeddingService = {
      async embedImageBuffer() {
        return basisVector(4);
      },
      async embedText() {
        return basisVector(4);
      },
    };
    const matchingService = createMatchingService({
      prisma,
      emailService: null,
      notificationService: null,
      env,
    });
    const worker = createJobWorker({
      prisma,
      env,
      embeddingService,
      matchingService,
    });

    const app = createApp({
      prisma,
      verifyGoogleToken: async (tok) =>
        tok === 'tok-a'
          ? USER_ALICE
          : {
              sub: 'queue-user-bob',
              email: 'bob.queue@kiit.ac.in',
              email_verified: true,
              name: 'Bob Queue',
              picture: null,
            },
      imageUploader: {
        async uploadImageBuffer() {
          return { imageUrl: 'https://example.com/x.png', imagePublicId: 'x' };
        },
        async deleteImage() {
          return { result: 'ok' };
        },
      },
      embeddingService,
      jobWorker: worker,
      syncJobs: false,
      env,
    });

    const alice = request.agent(app);
    const bob = request.agent(app);
    await alice.post('/api/auth/google').send({ idToken: 'tok-a' });
    await bob.post('/api/auth/google').send({ idToken: 'tok-b' });

    await alice.post('/api/items').send({
      type: 'lost',
      title: 'Lost Black Wireless Earbuds',
      description: 'Wireless earbuds case lost in library',
      category: 'electronics',
      location: 'Central Library',
    });
    await bob.post('/api/items').send({
      type: 'found',
      title: 'Found Black Wireless Earbuds',
      description: 'Wireless earbuds case found in library',
      category: 'electronics',
      location: 'Central Library',
      verificationQuestion: 'What color is the silicone cover?',
    });

    await worker.drain();

    const notifications = await prisma.notification.findMany({
      where: { type: 'MATCH_SUGGESTED' },
    });
    assert.equal(notifications.length, 2);
  });
});
