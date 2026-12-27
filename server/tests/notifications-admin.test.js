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
import { createNotificationService } from '../src/services/notification.service.js';

const envPath = fileURLToPath(new URL('../.env.test', import.meta.url));
dotenv.config({ path: envPath, override: true });

const baseEnv = loadEnv(process.env);
const env = {
  ...baseEnv,
  ADMIN_EMAILS: ['admin.ops@kiit.ac.in'],
};

const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
});

function basisVector(idx) {
  const vec = new Array(512).fill(0);
  vec[idx % 512] = 1;
  return l2Normalize(vec);
}

async function makePng(r, g, b) {
  return sharp({
    create: { width: 32, height: 32, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
}

const ADMIN = {
  sub: 'ops-admin',
  email: 'admin.ops@kiit.ac.in',
  email_verified: true,
  name: 'Ops Admin',
  picture: null,
};
const STUDENT_1 = {
  sub: 'ops-student-1',
  email: 'student1.ops@kiit.ac.in',
  email_verified: true,
  name: 'Student One',
  picture: null,
};
const STUDENT_2 = {
  sub: 'ops-student-2',
  email: 'student2.ops@kiit.ac.in',
  email_verified: true,
  name: 'Student Two',
  picture: null,
};
const STUDENT_3 = {
  sub: 'ops-student-3',
  email: 'student3.ops@kiit.ac.in',
  email_verified: true,
  name: 'Student Three',
  picture: null,
};

const PROFILES = {
  [`tok-${ADMIN.sub}`]: ADMIN,
  [`tok-${STUDENT_1.sub}`]: STUDENT_1,
  [`tok-${STUDENT_2.sub}`]: STUDENT_2,
  [`tok-${STUDENT_3.sub}`]: STUDENT_3,
};

function buildTestApp(notificationService = createNotificationService()) {
  const embeddingService = {
    async embedImageBuffer() {
      return basisVector(9);
    },
    async embedText() {
      return basisVector(9);
    },
  };

  const imageUploader = {
    async uploadImageBuffer() {
      return {
        imageUrl: 'https://example.com/ops.png',
        imagePublicId: 'findit/items/ops',
      };
    },
    async deleteImage() {
      return { result: 'ok' };
    },
  };

  const emailService = {
    async sendMatchNotification() {},
    async sendNewClaimNotification() {},
    async sendClaimApprovedNotification() {},
    async sendClaimRejectedNotification() {},
  };

  return {
    notificationService,
    app: createApp({
      prisma,
      verifyGoogleToken: async (tok) => PROFILES[tok],
      imageUploader,
      embeddingService,
      emailService,
      notificationService,
      env,
    }),
  };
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
  await prisma.itemReport.deleteMany();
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
  await prisma.itemReport.deleteMany();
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

describe('Notifications, Community Reporting, Visual Search & Admin Ops', () => {
  it('creates notifications, tracks unreadCount, marks read & read-all, and caps SSE at 3 connections', async () => {
    const notificationService = createNotificationService();
    const { app } = buildTestApp(notificationService);
    const { agent: s1, user: user1 } = await loginAs(app, STUDENT_1);

    // Simulate 4 SSE response objects -> capped at 3
    let endedCount = 0;
    const fakeRes = () => ({
      write() {},
      end() {
        endedCount += 1;
      },
    });
    notificationService.addSseClient(user1.id, fakeRes());
    notificationService.addSseClient(user1.id, fakeRes());
    notificationService.addSseClient(user1.id, fakeRes());
    notificationService.addSseClient(user1.id, fakeRes());
    assert.equal(notificationService.getConnectionCount(user1.id), 3);
    assert.equal(endedCount, 1);

    const n1 = await notificationService.notifyUser(prisma, {
      userId: user1.id,
      type: 'TEST_1',
      title: 'First alert',
      body: 'Hello 1',
      link: '/dashboard',
    });
    await notificationService.notifyUser(prisma, {
      userId: user1.id,
      type: 'TEST_2',
      title: 'Second alert',
      body: 'Hello 2',
    });

    const list1 = await s1.get('/api/notifications');
    assert.equal(list1.status, 200);
    assert.equal(list1.body.unreadCount, 2);
    assert.equal(list1.body.notifications.length, 2);

    const readOne = await s1.patch(`/api/notifications/${n1.id}/read`);
    assert.equal(readOne.status, 200);
    assert.ok(readOne.body.notification.readAt);

    const list2 = await s1.get('/api/notifications');
    assert.equal(list2.body.unreadCount, 1);

    const readAll = await s1.patch('/api/notifications/read-all');
    assert.equal(readAll.status, 200);

    const list3 = await s1.get('/api/notifications');
    assert.equal(list3.body.unreadCount, 0);
  });

  it('auto-quarantines an item after 3 unique reports and supports admin ops + RBAC', async () => {
    const { app } = buildTestApp();
    const { agent: admin } = await loginAs(app, ADMIN);
    const { agent: s1 } = await loginAs(app, STUDENT_1);
    const { agent: s2 } = await loginAs(app, STUDENT_2);
    const { agent: s3 } = await loginAs(app, STUDENT_3);

    const postRes = await s1.post('/api/items').send({
      type: 'lost',
      title: 'Spammy Post Title',
      description: 'Suspicious listing description',
      category: 'other',
      location: 'Central Library',
    });
    const itemId = postRes.body.item.id;

    // Non-admin blocked from /api/admin/*
    assert.equal((await s1.get('/api/admin/metrics')).status, 403);
    assert.equal((await s1.get('/api/admin/jobs')).status, 403);
    assert.equal((await s1.get('/api/admin/reports')).status, 403);

    // 3 unique reports -> quarantined
    const r1 = await s1
      .post(`/api/items/${itemId}/report`)
      .send({ reason: 'spam' });
    assert.equal(r1.status, 201);
    assert.equal(r1.body.quarantined, false);

    // Duplicate from same reporter blocked
    const dup = await s1
      .post(`/api/items/${itemId}/report`)
      .send({ reason: 'spam' });
    assert.equal(dup.status, 409);

    const r2 = await s2
      .post(`/api/items/${itemId}/report`)
      .send({ reason: 'fake_listing' });
    assert.equal(r2.status, 201);
    assert.equal(r2.body.quarantined, false);

    const r3 = await s3
      .post(`/api/items/${itemId}/report`)
      .send({ reason: 'inappropriate' });
    assert.equal(r3.status, 201);
    assert.equal(r3.body.quarantined, true);

    // Quarantined item excluded from public feed
    const feed = await request(app).get('/api/items');
    assert.equal(feed.status, 200);
    assert.equal(feed.body.items.length, 0);

    // Quarantined item blocked on public GET /:id, /:id/timeline, and POST /:id/claims
    assert.equal((await request(app).get(`/api/items/${itemId}`)).status, 404);
    assert.equal((await s2.get(`/api/items/${itemId}`)).status, 404);
    assert.equal((await request(app).get(`/api/items/${itemId}/timeline`)).status, 404);
    assert.equal((await s1.get(`/api/items/${itemId}`)).status, 200);
    assert.equal((await admin.get(`/api/items/${itemId}`)).status, 200);
    const quarantinedClaim = await s2
      .post(`/api/items/${itemId}/claims`)
      .send({ answer: 'Attempt on quarantined item' });
    assert.equal(quarantinedClaim.status, 409);
    assert.equal(quarantinedClaim.body.code, 'ITEM_QUARANTINED');

    // Admin sees reports, metrics, can restore item, and retry dead jobs
    const reportsRes = await admin.get('/api/admin/reports');
    assert.equal(reportsRes.status, 200);
    assert.equal(reportsRes.body.reports.length, 3);

    const restoreRes = await admin
      .patch(`/api/admin/reports/${r3.body.report.id}`)
      .send({ action: 'restore_item' });
    assert.equal(restoreRes.status, 200);

    const feedAfterRestore = await request(app).get('/api/items');
    assert.equal(feedAfterRestore.body.items.length, 1);

    const deadJob = await prisma.backgroundJob.create({
      data: {
        type: 'EMBED_AND_MATCH_ITEM',
        payload: { itemId },
        status: 'dead',
        attempts: 3,
        lastError: 'Simulated failure',
      },
    });

    const jobsRes = await admin.get('/api/admin/jobs');
    assert.equal(jobsRes.status, 200);
    assert.equal(jobsRes.body.jobs.length, 1);

    const retryRes = await admin.post(`/api/admin/jobs/${deadJob.id}/retry`);
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.body.job.status, 'pending');
    assert.equal(retryRes.body.job.attempts, 0);

    const metricsRes = await admin.get('/api/admin/metrics');
    assert.equal(metricsRes.status, 200);
    assert.ok(metricsRes.body.memory.rssMb > 0);
  });

  it('supports POST /api/items/search/visual, match dismissReason feedback, and GET /api/stats/public', async () => {
    const { app } = buildTestApp();
    const { agent: s1 } = await loginAs(app, STUDENT_1);
    const { agent: s2 } = await loginAs(app, STUDENT_2);
    const bluePng = await makePng(29, 78, 216);

    const lostRes = await s1.post('/api/items').send({
      type: 'lost',
      title: 'Blue Hydroflask Bottle',
      description: 'Lost insulated water bottle',
      category: 'bottle',
      location: 'Central Library',
      zoneId: 'central_library',
    });
    assert.equal(lostRes.status, 201);

    const foundRes = await s2
      .post('/api/items')
      .field('type', 'found')
      .field('title', 'Found Blue Bottle')
      .field('description', 'Blue insulated bottle near reading hall')
      .field('category', 'bottle')
      .field('location', 'Central Library')
      .field('zoneId', 'central_library')
      .field('verificationQuestion', 'What sticker is on it?')
      .attach('image', bluePng, { filename: 'blue.png', contentType: 'image/png' });
    assert.equal(foundRes.status, 201);

    // Visual search returns the open photo item without writing to DB
    const countBefore = await prisma.item.count();
    const visRes = await request(app)
      .post('/api/items/search/visual')
      .attach('image', bluePng, { filename: 'query.png', contentType: 'image/png' });
    assert.equal(visRes.status, 200);
    assert.equal(visRes.body.items.length, 1);
    assert.equal(visRes.body.items[0].id, foundRes.body.item.id);
    assert.equal(visRes.body.items[0].user.email, undefined);
    assert.equal(await prisma.item.count(), countBefore);

    // Public stats
    const statsRes = await request(app).get('/api/stats/public');
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.body.totalItems, 2);
    assert.equal(statsRes.body.openCount, 2);
    assert.equal(statsRes.body.returnedCount, 0);

    // Dismiss match with dismissReason stores MatchFeedback
    const matchesRes = await s1.get('/api/matches');
    if (matchesRes.body.matches.length > 0) {
      const matchId = matchesRes.body.matches[0].id;
      const dismissRes = await s1
        .patch(`/api/matches/${matchId}`)
        .send({ status: 'dismissed', dismissReason: 'wrong_color' });
      assert.equal(dismissRes.status, 200);
      const fb = await prisma.matchFeedback.findMany({ where: { matchId } });
      assert.equal(fb.length, 1);
      assert.equal(fb[0].reason, 'wrong_color');
    }
  });
});
