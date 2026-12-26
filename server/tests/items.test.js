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

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8ffff3f0005fe02fea7d66b4c0000000049454e44ae426082',
  'hex'
);

function makeDeterministicVector(seed = 1) {
  const raw = Array.from({ length: 512 }, (_, i) => Math.sin(seed + i * 0.1) + 1.5);
  return l2Normalize(raw);
}

function createMocks() {
  const calls = {
    uploads: [],
    deletes: [],
    embedImages: [],
    embedTexts: [],
  };

  let uploadCounter = 0;

  const imageUploader = {
    async uploadImageBuffer(buffer) {
      uploadCounter += 1;
      calls.uploads.push(buffer);
      return {
        imageUrl: `https://res.cloudinary.com/demo/image/upload/findit/items/test-${uploadCounter}.png`,
        imagePublicId: `findit/items/test-${uploadCounter}`,
      };
    },
    async deleteImage(publicId) {
      calls.deletes.push(publicId);
      return { result: 'ok' };
    },
  };

  const embeddingService = {
    async embedImageBuffer(buffer, mimeType) {
      calls.embedImages.push({ size: buffer.length, mimeType });
      return makeDeterministicVector(1);
    },
    async embedText(text) {
      calls.embedTexts.push(text);
      return makeDeterministicVector(2);
    },
  };

  return { calls, imageUploader, embeddingService };
}

async function loginAs(app, profile) {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/google')
    .send({ idToken: `token-for-${profile.sub}` });
  assert.equal(res.status, 200);
  return { agent, user: res.body.user };
}

function buildTestApp({ mocks, profiles = {} }) {
  return createApp({
    prisma,
    verifyGoogleToken: async (idToken) => {
      const profile = profiles[idToken];
      if (!profile) {
        throw new Error(`Unexpected token: ${idToken}`);
      }
      return profile;
    },
    imageUploader: mocks.imageUploader,
    embeddingService: mocks.embeddingService,
    env,
  });
}

beforeEach(async () => {
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
});

after(async () => {
  await prisma.item.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe('Items endpoints', () => {
  it('POST /api/items without auth cookie returns 401', async () => {
    const mocks = createMocks();
    const app = buildTestApp({ mocks });

    const res = await request(app).post('/api/items').send({
      type: 'lost',
      title: 'Lost Keys',
      description: 'Silver keychain near campus cafe',
      category: 'keys',
      location: 'Campus Cafe',
    });

    assert.equal(res.status, 401);
  });

  it('POST /api/items (found with PNG) uploads image, returns 201, and stores 512-dim vector', async () => {
    const mocks = createMocks();
    const profile = {
      sub: 'sub-owner-1',
      email: 'owner1@kiit.ac.in',
      email_verified: true,
      name: 'Owner One',
      picture: 'https://example.com/owner1.png',
    };
    const app = buildTestApp({
      mocks,
      profiles: { [`token-for-${profile.sub}`]: profile },
    });
    const { agent } = await loginAs(app, profile);

    const res = await agent
      .post('/api/items')
      .field('type', 'found')
      .field('title', 'Blue Water Bottle')
      .field('description', 'Insulated blue bottle found on bench')
      .field('category', 'bottle')
      .field('location', 'Central Library')
      .field('verificationQuestion', 'What sticker is on the cap?')
      .attach('image', TINY_PNG, { filename: 'bottle.png', contentType: 'image/png' });

    assert.equal(res.status, 201);
    assert.ok(res.body.item);
    assert.equal(res.body.item.type, 'found');
    assert.equal(res.body.item.title, 'Blue Water Bottle');
    assert.equal(res.body.item.imagePublicId, 'findit/items/test-1');
    assert.match(res.body.item.imageUrl, /^https:\/\/res\.cloudinary\.com\//);
    assert.equal(res.body.item.user.email, undefined);
    assert.equal(res.body.item.user.googleSub, undefined);
    assert.deepEqual(res.body.item.user, {
      id: res.body.item.userId,
      name: 'Owner One',
      avatarUrl: 'https://example.com/owner1.png',
    });

    assert.equal(mocks.calls.uploads.length, 1);
    assert.equal(mocks.calls.embedImages.length, 1);
    assert.equal(mocks.calls.embedTexts.length, 0);

    const rows = await prisma.$queryRaw`
      SELECT vector_dims(embedding) AS dims
      FROM items
      WHERE id = ${res.body.item.id}::uuid
    `;
    assert.equal(rows.length, 1);
    assert.equal(Number(rows[0].dims), 512);
  });

  it('POST /api/items (lost without image) calls embedText and stores 512-dim vector', async () => {
    const mocks = createMocks();
    const profile = {
      sub: 'sub-owner-2',
      email: 'owner2@kiit.ac.in',
      email_verified: true,
      name: 'Owner Two',
      picture: null,
    };
    const app = buildTestApp({
      mocks,
      profiles: { [`token-for-${profile.sub}`]: profile },
    });
    const { agent } = await loginAs(app, profile);

    const res = await agent.post('/api/items').send({
      type: 'lost',
      title: 'Black Earbuds Case',
      description: 'Matte black wireless earbuds charging case',
      category: 'electronics',
      location: 'Block 14 Auditorium',
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.item.imageUrl, null);
    assert.equal(res.body.item.imagePublicId, null);
    assert.equal(mocks.calls.uploads.length, 0);
    assert.equal(mocks.calls.embedImages.length, 0);
    assert.equal(mocks.calls.embedTexts.length, 1);
    assert.equal(
      mocks.calls.embedTexts[0],
      'Black Earbuds Case. Matte black wireless earbuds charging case. Category: electronics'
    );

    const rows = await prisma.$queryRaw`
      SELECT vector_dims(embedding) AS dims
      FROM items
      WHERE id = ${res.body.item.id}::uuid
    `;
    assert.equal(rows.length, 1);
    assert.equal(Number(rows[0].dims), 512);
  });

  it('POST /api/items (found) missing verificationQuestion returns 400', async () => {
    const mocks = createMocks();
    const profile = {
      sub: 'sub-owner-3',
      email: 'owner3@kiit.ac.in',
      email_verified: true,
      name: 'Owner Three',
      picture: null,
    };
    const app = buildTestApp({
      mocks,
      profiles: { [`token-for-${profile.sub}`]: profile },
    });
    const { agent } = await loginAs(app, profile);

    const res = await agent
      .post('/api/items')
      .field('type', 'found')
      .field('title', 'Student ID Card')
      .field('description', 'Found near main gate security desk')
      .field('category', 'id_card')
      .field('location', 'Main Gate');

    assert.equal(res.status, 400);
    assert.equal(res.body.error, 'Validation failed');
    assert.equal(mocks.calls.uploads.length, 0);
  });

  it('POST /api/items rejects non-image MIME types with 400', async () => {
    const mocks = createMocks();
    const profile = {
      sub: 'sub-owner-4',
      email: 'owner4@kiit.ac.in',
      email_verified: true,
      name: 'Owner Four',
      picture: null,
    };
    const app = buildTestApp({
      mocks,
      profiles: { [`token-for-${profile.sub}`]: profile },
    });
    const { agent } = await loginAs(app, profile);

    const res = await agent
      .post('/api/items')
      .field('type', 'lost')
      .field('title', 'Text Attachment Test')
      .field('description', 'Testing rejection of plain text files')
      .field('category', 'other')
      .field('location', 'Library')
      .attach('image', Buffer.from('not an image'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'INVALID_FILE_TYPE');
  });

  it('POST /api/items rejects files larger than 4 MB with 413', async () => {
    const mocks = createMocks();
    const profile = {
      sub: 'sub-owner-5',
      email: 'owner5@kiit.ac.in',
      email_verified: true,
      name: 'Owner Five',
      picture: null,
    };
    const app = buildTestApp({
      mocks,
      profiles: { [`token-for-${profile.sub}`]: profile },
    });
    const { agent } = await loginAs(app, profile);

    const oversized = Buffer.alloc(Math.ceil(4.5 * 1024 * 1024), 0);

    const res = await agent
      .post('/api/items')
      .field('type', 'lost')
      .field('title', 'Oversized Image Test')
      .field('description', 'Testing rejection of files over four MB')
      .field('category', 'other')
      .field('location', 'Cafeteria')
      .attach('image', oversized, {
        filename: 'huge.png',
        contentType: 'image/png',
      });

    assert.equal(res.status, 413);
    assert.equal(res.body.code, 'FILE_TOO_LARGE');
  });

  it('GET /api/items supports filtering, search, pagination, and omits user.email', async () => {
    const mocks = createMocks();
    const profile = {
      sub: 'sub-list',
      email: 'private-email@kiit.ac.in',
      email_verified: true,
      name: 'List User',
      picture: 'https://example.com/list.png',
    };
    const app = buildTestApp({
      mocks,
      profiles: { [`token-for-${profile.sub}`]: profile },
    });
    const { agent } = await loginAs(app, profile);

    const r1 = await agent.post('/api/items').send({
      type: 'lost',
      title: 'Red Backpack',
      description: 'Red canvas backpack with laptop sleeve',
      category: 'bag',
      location: 'Hostel KP-5',
    });
    assert.equal(r1.status, 201);

    const r2 = await agent.post('/api/items').send({
      type: 'found',
      title: 'Silver Keychain',
      description: 'Three brass keys on a silver ring',
      category: 'keys',
      location: 'Central Library',
      verificationQuestion: 'What color is the keychain tag?',
    });
    assert.equal(r2.status, 201);

    const r3 = await agent.post('/api/items').send({
      type: 'found',
      title: 'Blue Scientific Calculator',
      description: 'Casio FX-991EX found under desk',
      category: 'electronics',
      location: 'Campus 15',
      verificationQuestion: 'What name is written on the back?',
    });
    assert.equal(r3.status, 201);

    const filtered = await request(app).get('/api/items?type=found&category=keys');
    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.items.length, 1);
    assert.equal(filtered.body.items[0].title, 'Silver Keychain');
    assert.equal(filtered.body.items[0].user.email, undefined);
    assert.equal(filtered.body.items[0].user.googleSub, undefined);
    assert.deepEqual(filtered.body.items[0].user, {
      id: r2.body.item.userId,
      name: 'List User',
      avatarUrl: 'https://example.com/list.png',
    });

    const searched = await request(app).get('/api/items?q=calculator');
    assert.equal(searched.status, 200);
    assert.equal(searched.body.items.length, 1);
    assert.equal(searched.body.items[0].title, 'Blue Scientific Calculator');

    const paged = await request(app).get('/api/items?page=1&limit=2');
    assert.equal(paged.status, 200);
    assert.equal(paged.body.items.length, 2);
    assert.deepEqual(paged.body.pagination, {
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
  });

  it('GET /api/items/:id handles valid ID (200), invalid UUID (400), and missing ID (404)', async () => {
    const mocks = createMocks();
    const profile = {
      sub: 'sub-get-id',
      email: 'getid@kiit.ac.in',
      email_verified: true,
      name: 'Get By Id User',
      picture: null,
    };
    const app = buildTestApp({
      mocks,
      profiles: { [`token-for-${profile.sub}`]: profile },
    });
    const { agent } = await loginAs(app, profile);

    const created = await agent.post('/api/items').send({
      type: 'lost',
      title: 'Brown Leather Wallet',
      description: 'Contains metro card and college ID',
      category: 'wallet',
      location: 'Food Court',
    });
    assert.equal(created.status, 201);

    const found = await request(app).get(`/api/items/${created.body.item.id}`);
    assert.equal(found.status, 200);
    assert.equal(found.body.item.id, created.body.item.id);
    assert.equal(found.body.item.user.email, undefined);

    const invalid = await request(app).get('/api/items/not-a-uuid');
    assert.equal(invalid.status, 400);

    const missing = await request(app).get(
      '/api/items/00000000-0000-4000-8000-000000000000'
    );
    assert.equal(missing.status, 404);
    assert.equal(missing.body.code, 'ITEM_NOT_FOUND');
  });

  it('DELETE /api/items/:id forbids non-owners (403) and deletes DB row + image for owner (200)', async () => {
    const mocks = createMocks();
    const ownerProfile = {
      sub: 'sub-del-owner',
      email: 'del-owner@kiit.ac.in',
      email_verified: true,
      name: 'Delete Owner',
      picture: null,
    };
    const otherProfile = {
      sub: 'sub-del-other',
      email: 'del-other@kiit.ac.in',
      email_verified: true,
      name: 'Other User',
      picture: null,
    };
    const app = buildTestApp({
      mocks,
      profiles: {
        [`token-for-${ownerProfile.sub}`]: ownerProfile,
        [`token-for-${otherProfile.sub}`]: otherProfile,
      },
    });

    const { agent: ownerAgent } = await loginAs(app, ownerProfile);
    const { agent: otherAgent } = await loginAs(app, otherProfile);

    const created = await ownerAgent
      .post('/api/items')
      .field('type', 'found')
      .field('title', 'Green Hoodie')
      .field('description', 'Size M cotton hoodie left on chair')
      .field('category', 'clothing')
      .field('location', 'Seminar Hall')
      .field('verificationQuestion', 'What logo is on the sleeve?')
      .attach('image', TINY_PNG, { filename: 'hoodie.png', contentType: 'image/png' });
    assert.equal(created.status, 201);
    const itemId = created.body.item.id;
    const publicId = created.body.item.imagePublicId;

    const forbidden = await otherAgent.delete(`/api/items/${itemId}`);
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.body.code, 'FORBIDDEN');
    assert.equal(mocks.calls.deletes.length, 0);

    const deleted = await ownerAgent.delete(`/api/items/${itemId}`);
    assert.equal(deleted.status, 200);
    assert.deepEqual(deleted.body, { ok: true });
    assert.deepEqual(mocks.calls.deletes, [publicId]);

    const afterDelete = await prisma.item.findUnique({ where: { id: itemId } });
    assert.equal(afterDelete, null);
  });

  it('GET /api/items (open feed) still includes open items that have a suggested match', async () => {
    const mocks = createMocks();
    const userA = {
      sub: 'sub-feed-a',
      email: 'feeda@kiit.ac.in',
      email_verified: true,
      name: 'Feed User A',
      picture: null,
    };
    const userB = {
      sub: 'sub-feed-b',
      email: 'feedb@kiit.ac.in',
      email_verified: true,
      name: 'Feed User B',
      picture: null,
    };
    // Both embedText calls return the exact same vector so a suggested match is created
    mocks.embeddingService.embedText = async () => makeDeterministicVector(1);
    const app = buildTestApp({
      mocks,
      profiles: {
        [`token-for-${userA.sub}`]: userA,
        [`token-for-${userB.sub}`]: userB,
      },
    });
    const { agent: agentA } = await loginAs(app, userA);
    const { agent: agentB } = await loginAs(app, userB);

    const lostRes = await agentA.post('/api/items').send({
      type: 'lost',
      title: 'Matched Lost Keys',
      description: 'Brass keys near library',
      category: 'keys',
      location: 'Library',
    });
    assert.equal(lostRes.status, 201);

    const foundRes = await agentB.post('/api/items').send({
      type: 'found',
      title: 'Matched Found Keys',
      description: 'Brass keys found near library',
      category: 'keys',
      location: 'Library',
      verificationQuestion: 'What color is the keychain?',
    });
    assert.equal(foundRes.status, 201);

    const matchCount = await prisma.match.count();
    assert.equal(matchCount, 1);

    const feedRes = await request(app).get('/api/items');
    assert.equal(feedRes.status, 200);
    const feedIds = feedRes.body.items.map((item) => item.id);
    assert.ok(feedIds.includes(foundRes.body.item.id));
    assert.ok(feedIds.includes(lostRes.body.item.id));
  });

  it('POST /api/items deletes uploaded Cloudinary image when embedImageBuffer throws', async () => {
    const mocks = createMocks();
    mocks.embeddingService.embedImageBuffer = async () => {
      throw new Error('CLIP inference failed');
    };
    const profile = {
      sub: 'sub-orphan-cleanup',
      email: 'orphan@kiit.ac.in',
      email_verified: true,
      name: 'Orphan Cleanup',
      picture: null,
    };
    const app = buildTestApp({
      mocks,
      profiles: { [`token-for-${profile.sub}`]: profile },
    });
    const { agent } = await loginAs(app, profile);

    const res = await agent
      .post('/api/items')
      .field('type', 'found')
      .field('title', 'Orphan Image Test')
      .field('description', 'Should clean up Cloudinary on embedding failure')
      .field('category', 'other')
      .field('location', 'Block 1')
      .field('verificationQuestion', 'What color is the pouch?')
      .attach('image', TINY_PNG, { filename: 'orphan.png', contentType: 'image/png' });

    assert.equal(res.status, 500);
    assert.equal(mocks.calls.uploads.length, 1);
    assert.deepEqual(mocks.calls.deletes, ['findit/items/test-1']);
    assert.equal(await prisma.item.count(), 0);
  });

  it('GET /api/items/mine requires auth (401) and returns only the authenticated user items (200)', async () => {
    const mocks = createMocks();
    const userA = {
      sub: 'sub-mine-a',
      email: 'minea@kiit.ac.in',
      email_verified: true,
      name: 'Mine User A',
      picture: null,
    };
    const userB = {
      sub: 'sub-mine-b',
      email: 'mineb@kiit.ac.in',
      email_verified: true,
      name: 'Mine User B',
      picture: null,
    };
    const app = buildTestApp({
      mocks,
      profiles: {
        [`token-for-${userA.sub}`]: userA,
        [`token-for-${userB.sub}`]: userB,
      },
    });
    const { agent: agentA } = await loginAs(app, userA);
    const { agent: agentB } = await loginAs(app, userB);

    const unauth = await request(app).get('/api/items/mine');
    assert.equal(unauth.status, 401);

    const postA = await agentA.post('/api/items').send({
      type: 'lost',
      title: 'User A Backpack',
      description: 'Navy backpack owned by User A',
      category: 'bag',
      location: 'Hostel 1',
    });
    assert.equal(postA.status, 201);

    const postB = await agentB.post('/api/items').send({
      type: 'lost',
      title: 'User B Bottle',
      description: 'Steel bottle owned by User B',
      category: 'bottle',
      location: 'Hostel 2',
    });
    assert.equal(postB.status, 201);

    const mineA = await agentA.get('/api/items/mine');
    assert.equal(mineA.status, 200);
    assert.equal(mineA.body.items.length, 1);
    assert.equal(mineA.body.items[0].id, postA.body.item.id);
    assert.equal(mineA.body.items[0].user.email, undefined);
  });
});
