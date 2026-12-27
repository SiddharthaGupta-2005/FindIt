import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { loadEnv } from '../src/config/env.js';
import { createItemWithEmbedding } from '../src/repositories/item.repository.js';
import { findHybridCandidates } from '../src/repositories/match.repository.js';
import { l2Normalize } from '../src/services/embedding.service.js';

const envPath = fileURLToPath(new URL('../.env.test', import.meta.url));
dotenv.config({ path: envPath, override: true });

const env = loadEnv(process.env);
const prisma = new PrismaClient({
  datasources: { db: { url: env.DATABASE_URL } },
});

function unitVec(dim, extra = []) {
  const vec = new Array(512).fill(0);
  vec[dim % 512] = 1;
  for (const [idx, val] of extra) {
    vec[idx % 512] = val;
  }
  return l2Normalize(vec);
}

const COLORS = {
  red: [{ lab: [48, 68, 45], hex: '#c82323', name: 'red', weight: 1 }],
  blue: [{ lab: [36, 15, -62], hex: '#1d4ed8', name: 'blue', weight: 1 }],
  black: [{ lab: [12, 0, 0], hex: '#1c1c1c', name: 'black', weight: 1 }],
  silver: [{ lab: [78, 0, 0], hex: '#c4c4c4', name: 'silver', weight: 1 }],
  green: [{ lab: [55, -52, 42], hex: '#15803d', name: 'green', weight: 1 }],
  yellow: [{ lab: [86, -4, 78], hex: '#eab308', name: 'yellow', weight: 1 }],
};

function buildGoldenCases() {
  const cases = [];

  // 1-6: Visual twins (matching image + text + color + zone)
  const visualItems = [
    ['Black Sony Headphones', 'Over ear wireless headphones', 'electronics', 'central_library', 'black'],
    ['Red Nike Duffel Bag', 'Gym sports duffel bag with strap', 'bag', 'sports_complex', 'red'],
    ['Silver MacBook Pro Charger', 'White and silver USB-C power brick', 'electronics', 'academic_block_a', 'silver'],
    ['Green Canvas Tote Bag', 'Canvas tote with notebook inside', 'bag', 'student_center', 'green'],
    ['Blue Steel Water Bottle', 'Insulated steel bottle with loop cap', 'bottle', 'main_cafeteria', 'blue'],
    ['Yellow Raincoat Jacket', 'Foldable rain jacket with hood', 'clothing', 'hostel_north', 'yellow'],
  ];

  visualItems.forEach(([title, desc, cat, zone, color], idx) => {
    const dim = 10 + idx * 3;
    cases.push({
      label: `visual_twin_${idx + 1}`,
      lost: {
        title: `Lost ${title}`,
        description: desc,
        category: cat,
        location: zone,
        zoneId: zone,
        imageUrl: `https://example.com/lost-${idx}.png`,
        colorSignature: COLORS[color],
        imageEmbedding: unitVec(dim),
        textEmbedding: unitVec(dim, [[dim + 1, 0.15]]),
        legacyEmbedding: unitVec(dim),
      },
      trueFound: {
        title: `Found ${title}`,
        description: `${desc} picked up nearby`,
        category: cat,
        location: zone,
        zoneId: zone,
        imageUrl: `https://example.com/found-${idx}.png`,
        colorSignature: COLORS[color],
        imageEmbedding: unitVec(dim, [[dim + 1, 0.08]]),
        textEmbedding: unitVec(dim, [[dim + 1, 0.18]]),
        legacyEmbedding: unitVec(dim, [[dim + 1, 0.08]]),
      },
      distractors: [
        {
          title: `Found Wrong Color Accessory ${idx + 1}`,
          description: 'Mismatched color item turned in at south hostel',
          category: cat,
          location: 'hostel_south',
          zoneId: 'hostel_south',
          imageUrl: `https://example.com/dist-${idx}.png`,
          colorSignature: COLORS[color === 'red' ? 'blue' : 'red'],
          imageEmbedding: unitVec(dim, [[dim + 2, 0.9]]), // cosine ~0.74 in baseline
          textEmbedding: unitVec(dim + 120),
          legacyEmbedding: unitVec(dim, [[dim + 2, 0.9]]),
        },
      ],
    });
  });

  // 7-12: Text-only Lost vs Photo Found (legacy single-vector baseline misses because text != photo vector)
  const crossModal = [
    ['Blue Hydroflask Bottle', 'Insulated 32oz blue water bottle', 'bottle', 'central_library', 'blue'],
    ['Red Leather Card Wallet', 'Slim red card holder wallet', 'wallet', 'main_cafeteria', 'red'],
    ['Green Spiral Lab Notebook', 'Physics lab notes green cover', 'books', 'academic_block_b', 'green'],
    ['Black Casio Scientific Calculator', 'FX-991EX scientific calculator', 'electronics', 'academic_block_a', 'black'],
    ['Yellow Keychain with Locker Key', 'Brass key on bright yellow tag', 'keys', 'student_center', 'yellow'],
    ['Silver Apple Pencil Stylus', 'Second gen stylus pen', 'electronics', 'central_library', 'silver'],
  ];

  crossModal.forEach(([title, desc, cat, zone, color], idx) => {
    const textDim = 100 + idx * 3;
    const imgDim = 200 + idx * 3;
    cases.push({
      label: `text_to_photo_${idx + 1}`,
      lost: {
        title: `Lost ${title}`,
        description: desc,
        category: cat,
        location: zone,
        zoneId: zone,
        imageUrl: null,
        colorSignature: null,
        imageEmbedding: null,
        textEmbedding: unitVec(textDim),
        legacyEmbedding: unitVec(textDim),
      },
      trueFound: {
        title: `Found ${title}`,
        description: `${desc} turned in`,
        category: cat,
        location: zone,
        zoneId: zone,
        imageUrl: `https://example.com/cm-found-${idx}.png`,
        colorSignature: COLORS[color],
        // Photo item has BOTH imageEmbedding and textEmbedding in v2, while legacy `embedding` only holds imageEmbedding!
        imageEmbedding: unitVec(imgDim),
        textEmbedding: unitVec(textDim, [[textDim + 1, 0.1]]),
        legacyEmbedding: unitVec(imgDim),
      },
      distractors: [
        {
          title: 'Found Random Item in Library',
          description: 'Unrelated generic item',
          category: 'other',
          location: 'hostel_south',
          zoneId: 'hostel_south',
          imageUrl: `https://example.com/cm-dist-${idx}.png`,
          colorSignature: COLORS.black,
          imageEmbedding: unitVec(textDim, [[textDim + 2, 0.85]]), // tricks single-vec text-only search
          textEmbedding: unitVec(textDim + 80),
          legacyEmbedding: unitVec(textDim, [[textDim + 2, 0.85]]),
        },
      ],
    });
  });

  // 13-18: Same-category wrong-color hard negatives
  const colorConflicts = [
    ['Red Insulated Tumbler', 'Stainless tumbler mug', 'bottle', 'central_library', 'red', 'blue'],
    ['Blue Canvas Backpack', 'Campus backpack with laptop sleeve', 'bag', 'academic_block_a', 'blue', 'red'],
    ['Green Hoodie Sweatshirt', 'Cotton pullover hoodie', 'clothing', 'sports_complex', 'green', 'yellow'],
    ['Yellow Badminton Racket Cover', 'Zippered sports cover', 'other', 'sports_complex', 'yellow', 'blue'],
    ['Red Umbrella Compact', 'Folding umbrella', 'other', 'main_cafeteria', 'red', 'green'],
    ['Blue Wired Earphones Case', 'Small zippered earphone pouch', 'electronics', 'student_center', 'blue', 'yellow'],
  ];

  colorConflicts.forEach(([title, desc, cat, zone, trueColor, wrongColor], idx) => {
    const dim = 300 + idx * 3;
    cases.push({
      label: `color_conflict_${idx + 1}`,
      lost: {
        title: `Lost ${title}`,
        description: desc,
        category: cat,
        location: zone,
        zoneId: zone,
        imageUrl: `https://example.com/cc-lost-${idx}.png`,
        colorSignature: COLORS[trueColor],
        imageEmbedding: unitVec(dim),
        textEmbedding: unitVec(dim, [[dim + 1, 0.2]]),
        legacyEmbedding: unitVec(dim),
      },
      trueFound: {
        title: `Found ${title}`,
        description: `${desc} left on desk`,
        category: cat,
        location: zone,
        zoneId: zone,
        imageUrl: `https://example.com/cc-true-${idx}.png`,
        colorSignature: COLORS[trueColor],
        imageEmbedding: unitVec(dim, [[dim + 1, 0.72]]), // cosine ~0.81
        textEmbedding: unitVec(dim, [[dim + 1, 0.25]]),
        legacyEmbedding: unitVec(dim, [[dim + 1, 0.72]]),
      },
      distractors: [
        {
          title: `Found ${wrongColor} ${cat} lookalike ${idx + 1}`,
          description: `Different ${wrongColor} colored item in hostel`,
          category: cat,
          location: 'hostel_south',
          zoneId: 'hostel_south',
          imageUrl: `https://example.com/cc-wrong-${idx}.png`,
          colorSignature: COLORS[wrongColor],
          // Distractor beats trueFound in baseline single-vector cosine (0.86 vs 0.81), while CIELAB color conflict drops it < 0.55 in v2
          imageEmbedding: unitVec(dim, [[dim + 1, 0.58]]),
          textEmbedding: unitVec(dim + 150),
          legacyEmbedding: unitVec(dim, [[dim + 1, 0.58]]),
        },
      ],
    });
  });

  // 19-24: Typo queries (lexical pg_trgm recovery where CLIP vector degrades below 0.72)
  const typos = [
    ['earpod case', 'Apple AirPods charging case', 'electronics', 'central_library'],
    ['hydroflsk botle', 'Blue Hydroflask Bottle', 'bottle', 'main_cafeteria'],
    ['kiit idcrd', 'KIIT Student ID Card', 'id_card', 'academic_block_a'],
    ['scintific calclator', 'Scientific Calculator', 'electronics', 'academic_block_b'],
    ['lether walet', 'Brown Leather Wallet', 'wallet', 'student_center'],
    ['brass keychian', 'Brass Keychain Ring', 'keys', 'hostel_north'],
  ];

  typos.forEach(([typoTitle, realTitle, cat, zone], idx) => {
    const dim = 380 + idx * 3;
    cases.push({
      label: `typo_${idx + 1}`,
      lost: {
        title: typoTitle,
        description: `Lost ${typoTitle} near ${zone}`,
        category: cat,
        location: zone,
        zoneId: zone,
        imageUrl: null,
        colorSignature: null,
        imageEmbedding: null,
        // Degraded typo vector: cosine = 0.60 with trueFound (< 0.72 baseline cutoff)
        textEmbedding: unitVec(dim, [[dim + 1, 1.33]]),
        legacyEmbedding: unitVec(dim, [[dim + 1, 1.33]]),
      },
      trueFound: {
        title: realTitle,
        description: `Found ${realTitle} at ${zone}`,
        category: cat,
        location: zone,
        zoneId: zone,
        imageUrl: null,
        colorSignature: null,
        imageEmbedding: null,
        textEmbedding: unitVec(dim),
        legacyEmbedding: unitVec(dim),
      },
      distractors: [],
    });
  });

  // 25-30: Campus zone proximity (nearby zone beats distant zone when embeddings tie)
  const zones = [
    ['central_library', 'student_center', 'hostel_south'],
    ['student_center', 'main_cafeteria', 'hostel_north'],
    ['main_cafeteria', 'central_library', 'hostel_north'],
    ['academic_block_a', 'academic_block_b', 'sports_complex'],
    ['academic_block_b', 'central_library', 'sports_complex'],
    ['central_library', 'central_library', 'hostel_south'],
  ];

  zones.forEach(([lostZone, nearZone, farZone], idx) => {
    const dim = 440 + idx * 3;
    cases.push({
      label: `zone_prox_${idx + 1}`,
      lost: {
        title: `Lost Campus Notebook ${idx + 1}`,
        description: 'Spiral notebook with class notes',
        category: 'books',
        location: lostZone,
        zoneId: lostZone,
        imageUrl: null,
        colorSignature: null,
        imageEmbedding: null,
        textEmbedding: unitVec(dim),
        legacyEmbedding: unitVec(dim),
      },
      trueFound: {
        title: `Found Campus Notebook ${idx + 1}`,
        description: 'Spiral notebook with class notes',
        category: 'books',
        location: nearZone,
        zoneId: nearZone,
        imageUrl: null,
        colorSignature: null,
        imageEmbedding: null,
        textEmbedding: unitVec(dim, [[dim + 1, 0.85]]), // cosine 0.76 (slightly weaker raw vector than distractor 0.80)
        legacyEmbedding: unitVec(dim, [[dim + 1, 0.85]]),
      },
      distractors: [
        {
          title: `Found Spiral Sketchbook ${idx + 1}`,
          description: 'Different sketchbook found far away',
          category: 'books',
          location: farZone,
          zoneId: farZone,
          imageUrl: null,
          colorSignature: null,
          imageEmbedding: null,
          textEmbedding: unitVec(dim, [[dim + 1, 0.75]]), // cosine 0.80 > 0.76 trueFound in baseline, but < 0.55 after RRF without lexical/zone
          legacyEmbedding: unitVec(dim, [[dim + 1, 0.75]]),
        },
      ],
    });
  });

  return cases;
}

async function runBaselineQuery(itemId, limit = 5) {
  const sourceRows = await prisma.$queryRaw`
    SELECT id, type, user_id, embedding::text AS embedding_text
    FROM "items"
    WHERE id = ${itemId}::uuid
  `;
  const source = sourceRows[0];
  if (!source?.embedding_text) return [];

  const rows = await prisma.$queryRaw`
    SELECT
      candidate.id AS candidate_id,
      (1 - (candidate.embedding <=> ${source.embedding_text}::vector))::float8 AS sim
    FROM "items" candidate
    WHERE candidate.type <> ${source.type}::"ItemType"
      AND candidate.status = 'open'
      AND candidate.user_id <> ${source.user_id}::uuid
      AND candidate.embedding IS NOT NULL
      AND (1 - (candidate.embedding <=> ${source.embedding_text}::vector)) >= 0.72
    ORDER BY candidate.embedding <=> ${source.embedding_text}::vector ASC
    LIMIT ${limit}
  `;

  return rows.map((r) => r.candidate_id);
}

function scoreCase(rankedIds, relevantId) {
  const idx = rankedIds.indexOf(relevantId);
  const top1Hit = idx === 0 ? 1 : 0;
  const top3Hits = idx >= 0 && idx < 3 ? 1 : 0;
  const top5Hit = idx >= 0 && idx < 5 ? 1 : 0;

  const p1 = rankedIds.length >= 1 ? top1Hit : 0;
  const denom3 = Math.min(3, rankedIds.length);
  const p3 = denom3 > 0 ? top3Hits / denom3 : 0;
  const recall5 = top5Hit;
  const mrr = idx >= 0 && idx < 5 ? 1 / (idx + 1) : 0;
  const ndcg5 = idx >= 0 && idx < 5 ? 1 / Math.log2(idx + 2) : 0;

  return { p1, p3, recall5, mrr, ndcg5 };
}

function averageMetrics(records) {
  const n = records.length || 1;
  const sum = records.reduce(
    (acc, r) => ({
      p1: acc.p1 + r.p1,
      p3: acc.p3 + r.p3,
      recall5: acc.recall5 + r.recall5,
      mrr: acc.mrr + r.mrr,
      ndcg5: acc.ndcg5 + r.ndcg5,
    }),
    { p1: 0, p3: 0, recall5: 0, mrr: 0, ndcg5: 0 }
  );
  return {
    p1: sum.p1 / n,
    p3: sum.p3 / n,
    recall5: sum.recall5 / n,
    mrr: sum.mrr / n,
    ndcg5: sum.ndcg5 / n,
  };
}

async function main() {
  const cases = buildGoldenCases();
  const baselineResults = [];
  const v2Results = [];

  try {
    await prisma.claim.deleteMany();
    await prisma.match.deleteMany();
    await prisma.item.deleteMany();
    await prisma.user.deleteMany();

    const lostOwner = await prisma.user.create({
      data: {
        googleSub: 'eval-lost-owner',
        email: 'eval-lost@kiit.ac.in',
        name: 'Eval Lost Owner',
      },
    });
    const foundOwner = await prisma.user.create({
      data: {
        googleSub: 'eval-found-owner',
        email: 'eval-found@kiit.ac.in',
        name: 'Eval Found Owner',
      },
    });

    for (let i = 0; i < cases.length; i += 1) {
      const c = cases[i];
      await prisma.item.deleteMany();

      const lostItem = await createItemWithEmbedding(
        prisma,
        {
          userId: lostOwner.id,
          type: 'lost',
          title: c.lost.title,
          description: c.lost.description,
          category: c.lost.category,
          location: c.lost.location,
          zoneId: c.lost.zoneId,
          imageUrl: c.lost.imageUrl,
          colorSignature: c.lost.colorSignature,
          embeddingStatus: 'ready',
        },
        {
          embedding: c.lost.legacyEmbedding,
          imageEmbedding: c.lost.imageEmbedding,
          textEmbedding: c.lost.textEmbedding,
        }
      );

      const trueFoundItem = await createItemWithEmbedding(
        prisma,
        {
          userId: foundOwner.id,
          type: 'found',
          title: c.trueFound.title,
          description: c.trueFound.description,
          category: c.trueFound.category,
          location: c.trueFound.location,
          zoneId: c.trueFound.zoneId,
          imageUrl: c.trueFound.imageUrl,
          colorSignature: c.trueFound.colorSignature,
          verificationQuestion: 'Describe one unique mark?',
          embeddingStatus: 'ready',
        },
        {
          embedding: c.trueFound.legacyEmbedding,
          imageEmbedding: c.trueFound.imageEmbedding,
          textEmbedding: c.trueFound.textEmbedding,
        }
      );

      for (const dist of c.distractors) {
        await createItemWithEmbedding(
          prisma,
          {
            userId: foundOwner.id,
            type: 'found',
            title: dist.title,
            description: dist.description,
            category: dist.category,
            location: dist.location,
            zoneId: dist.zoneId,
            imageUrl: dist.imageUrl,
            colorSignature: dist.colorSignature,
            verificationQuestion: 'Describe one unique mark?',
            embeddingStatus: 'ready',
          },
          {
            embedding: dist.legacyEmbedding,
            imageEmbedding: dist.imageEmbedding,
            textEmbedding: dist.textEmbedding,
          }
        );
      }

      const baselineRanked = await runBaselineQuery(lostItem.id, 5);
      const v2Hybrid = await findHybridCandidates(prisma, {
        itemId: lostItem.id,
        threshold: 0.55,
        limit: 5,
      });
      const v2Ranked = v2Hybrid.candidates.map((cand) => cand.candidateId);

      baselineResults.push(scoreCase(baselineRanked, trueFoundItem.id));
      v2Results.push(scoreCase(v2Ranked, trueFoundItem.id));
    }

    const baseAvg = averageMetrics(baselineResults);
    const v2Avg = averageMetrics(v2Results);

    console.log('\n=== FindIt Matching 30-Case Ranking Logic Test (Synthetic Vectors) ===');
    console.log(
      'Note: Uses synthetic vectors to test ranking logic. Does not measure real CLIP model accuracy.\n'
    );
    console.table({
      'Baseline (Single-Vector)': {
        'Precision@1': baseAvg.p1.toFixed(3),
        'Precision@3': baseAvg.p3.toFixed(3),
        'Recall@5': baseAvg.recall5.toFixed(3),
        MRR: baseAvg.mrr.toFixed(3),
        'NDCG@5': baseAvg.ndcg5.toFixed(3),
      },
      'FindIt v2 (4-Signal RRF)': {
        'Precision@1': v2Avg.p1.toFixed(3),
        'Precision@3': v2Avg.p3.toFixed(3),
        'Recall@5': v2Avg.recall5.toFixed(3),
        MRR: v2Avg.mrr.toFixed(3),
        'NDCG@5': v2Avg.ndcg5.toFixed(3),
      },
    });

    const passed =
      v2Avg.recall5 >= 0.88 &&
      v2Avg.p3 >= 0.85 &&
      v2Avg.mrr > baseAvg.mrr;

    if (!passed) {
      console.error('Ranking logic test failed:', { baseAvg, v2Avg });
      process.exitCode = 1;
    } else {
      console.log('Ranking logic test PASSED (synthetic vectors only — not real CLIP accuracy).');
    }
  } finally {
    await prisma.claim.deleteMany();
    await prisma.match.deleteMany();
    await prisma.item.deleteMany();
    await prisma.user.deleteMany();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
