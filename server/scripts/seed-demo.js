import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { createItemWithEmbedding } from '../src/repositories/item.repository.js';
import { upsertMatches } from '../src/repositories/match.repository.js';
import { l2Normalize } from '../src/services/embedding.service.js';

const force = process.argv.includes('--force');
if (process.env.NODE_ENV === 'production' && !force) {
  console.error('Refusing to run demo seeder in production without --force');
  process.exit(1);
}

const prisma = new PrismaClient();

function seedVec(dim, extra = []) {
  const vec = new Array(512).fill(0);
  vec[dim % 512] = 1;
  for (const [idx, val] of extra) {
    vec[idx % 512] = val;
  }
  return l2Normalize(vec);
}

const DEMO_USERS = [
  {
    googleSub: 'demo-sub-alice',
    email: 'demo.alice@kiit.ac.in',
    name: 'Aarav Sharma',
    role: 'student',
  },
  {
    googleSub: 'demo-sub-bob',
    email: 'demo.bob@kiit.ac.in',
    name: 'Priya Verma',
    role: 'student',
  },
  {
    googleSub: 'demo-sub-admin',
    email: 'demo.admin@kiit.ac.in',
    name: 'Campus Ops Admin',
    role: 'admin',
  },
];

const DEMO_ITEMS = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    ownerEmail: 'demo.alice@kiit.ac.in',
    type: 'lost',
    title: 'Lost Blue Hydroflask Bottle',
    description: '32oz cobalt blue insulated bottle with KIIT robotics sticker',
    category: 'bottle',
    location: 'Central Library 2nd Floor',
    zoneId: 'central_library',
    colorSignature: [{ lab: [36, 15, -62], hex: '#1d4ed8', name: 'blue', weight: 1 }],
    vec: seedVec(1),
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    ownerEmail: 'demo.bob@kiit.ac.in',
    type: 'found',
    title: 'Found Blue Insulated Bottle',
    description: 'Cobalt blue bottle found near library reading desk',
    category: 'bottle',
    location: 'Central Library',
    zoneId: 'central_library',
    verificationQuestion: 'What club sticker is near the base?',
    colorSignature: [{ lab: [36, 15, -62], hex: '#1d4ed8', name: 'blue', weight: 1 }],
    vec: seedVec(1, [[2, 0.08]]),
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    ownerEmail: 'demo.alice@kiit.ac.in',
    type: 'lost',
    title: 'Lost Apple AirPods Charging Case',
    description: 'White wireless earbuds case left near food court',
    category: 'electronics',
    location: 'Main Food Court / Cafeteria',
    zoneId: 'main_cafeteria',
    colorSignature: [{ lab: [92, 0, 0], hex: '#ececec', name: 'white', weight: 1 }],
    vec: seedVec(5),
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    ownerEmail: 'demo.bob@kiit.ac.in',
    type: 'found',
    title: 'Found White Wireless Earbuds Case',
    description: 'White AirPods case picked up at cafeteria counter',
    category: 'electronics',
    location: 'Main Cafeteria',
    zoneId: 'main_cafeteria',
    verificationQuestion: 'What engraving or scratch is on the lid?',
    colorSignature: [{ lab: [92, 0, 0], hex: '#ececec', name: 'white', weight: 1 }],
    vec: seedVec(5, [[6, 0.06]]),
  },
  {
    id: '10000000-0000-4000-8000-000000000005',
    ownerEmail: 'demo.alice@kiit.ac.in',
    type: 'lost',
    title: 'Lost KIIT Student ID Card',
    description: 'CSE 3rd year smart ID card on black lanyard',
    category: 'id_card',
    location: 'Academic Block A',
    zoneId: 'academic_block_a',
    colorSignature: [{ lab: [16, 0, 0], hex: '#262626', name: 'black', weight: 1 }],
    vec: seedVec(10),
  },
  {
    id: '10000000-0000-4000-8000-000000000006',
    ownerEmail: 'demo.bob@kiit.ac.in',
    type: 'found',
    title: 'Found Casio FX-991EX Calculator',
    description: 'Black scientific calculator left in Room 302',
    category: 'electronics',
    location: 'Academic Block B',
    zoneId: 'academic_block_b',
    verificationQuestion: 'What initials are written on the back cover?',
    colorSignature: [{ lab: [14, 0, 0], hex: '#202020', name: 'black', weight: 1 }],
    vec: seedVec(15),
  },
  {
    id: '10000000-0000-4000-8000-000000000007',
    ownerEmail: 'demo.alice@kiit.ac.in',
    type: 'lost',
    title: 'Lost Red Sports Duffel Bag',
    description: 'Red gym bag with badminton racket inside',
    category: 'bag',
    location: 'Sports Complex & Grounds',
    zoneId: 'sports_complex',
    colorSignature: [{ lab: [48, 68, 45], hex: '#c82323', name: 'red', weight: 1 }],
    vec: seedVec(20),
  },
  {
    id: '10000000-0000-4000-8000-000000000008',
    ownerEmail: 'demo.bob@kiit.ac.in',
    type: 'found',
    title: 'Found Brass Hostel Keychain',
    description: 'Three hostel room keys with yellow tag',
    category: 'keys',
    location: 'North Hostels Gate',
    zoneId: 'hostel_north',
    verificationQuestion: 'What room number tag is on the ring?',
    colorSignature: [{ lab: [84, -4, 72], hex: '#eab308', name: 'yellow', weight: 1 }],
    vec: seedVec(25),
  },
];

async function main() {
  const userByEmail = new Map();
  for (const u of DEMO_USERS) {
    const record = await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role },
      create: u,
    });
    userByEmail.set(u.email, record);
  }

  for (const item of DEMO_ITEMS) {
    const existing = await prisma.item.findUnique({ where: { id: item.id } });
    if (existing) continue;

    const owner = userByEmail.get(item.ownerEmail);
    await createItemWithEmbedding(
      prisma,
      {
        id: item.id,
        userId: owner.id,
        type: item.type,
        title: item.title,
        description: item.description,
        category: item.category,
        location: item.location,
        zoneId: item.zoneId,
        verificationQuestion: item.verificationQuestion ?? null,
        colorSignature: item.colorSignature,
        embeddingStatus: 'ready',
      },
      {
        embedding: item.vec,
        imageEmbedding: item.vec,
        textEmbedding: item.vec,
      }
    );

    await prisma.itemEvent.createMany({
      data: [
        {
          itemId: item.id,
          actorId: owner.id,
          eventType: 'POSTED',
          metadata: { zoneId: item.zoneId },
        },
        {
          itemId: item.id,
          actorId: owner.id,
          eventType: 'EMBEDDED',
          metadata: { seeded: true },
        },
      ],
    });
  }

  await upsertMatches(prisma, [
    {
      lostItemId: '10000000-0000-4000-8000-000000000001',
      foundItemId: '10000000-0000-4000-8000-000000000002',
      similarityScore: 0.94,
      confidenceTier: 'strong',
      matchReasons: [
        { code: 'visual', label: 'Visual match 99%' },
        { code: 'color', label: 'Matching blue color' },
        { code: 'zone', label: 'Same zone (Central Library)' },
      ],
    },
    {
      lostItemId: '10000000-0000-4000-8000-000000000003',
      foundItemId: '10000000-0000-4000-8000-000000000004',
      similarityScore: 0.91,
      confidenceTier: 'strong',
      matchReasons: [
        { code: 'text', label: 'Text match 98%' },
        { code: 'zone', label: 'Same zone (Main Food Court / Cafeteria)' },
      ],
    },
  ]);

  console.log('Seeded FindIt v2 demo users, 8 items across campus zones, and RRF matches.');
}

main()
  .catch((err) => {
    console.error('Demo seed error:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
