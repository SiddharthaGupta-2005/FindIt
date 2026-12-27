import { getCampusZone, getZoneDistanceScore, resolveZoneId } from '../config/campusZones.js';
import { computeColorSimilarity } from '../services/color.service.js';

export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
};

const INTERNAL_USER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
  email: true,
};

const SAFE_MATCH_INCLUDE = {
  lostItem: {
    include: {
      user: { select: SAFE_USER_SELECT },
    },
  },
  foundItem: {
    include: {
      user: { select: SAFE_USER_SELECT },
    },
  },
};

const INTERNAL_MATCH_INCLUDE = {
  lostItem: {
    include: {
      user: { select: INTERNAL_USER_SELECT },
    },
  },
  foundItem: {
    include: {
      user: { select: INTERNAL_USER_SELECT },
    },
  },
};

const RRF_K = 60;
const WEIGHT_VISUAL = 0.45;
const WEIGHT_TEXT = 0.35;
const WEIGHT_LEXICAL = 0.2;

export function deriveConfidenceTier(score) {
  if (score >= 0.8) return 'strong';
  if (score >= 0.65) return 'likely';
  return 'possible';
}

export async function findHybridCandidates(
  prisma,
  { itemId, threshold = 0.55, limit = 20 }
) {
  const sourceRows = await prisma.$queryRaw`
    SELECT
      id,
      type,
      user_id,
      title,
      description,
      category,
      location,
      zone_id,
      occurred_at,
      color_signature,
      image_embedding::text AS image_embedding_text,
      text_embedding::text AS text_embedding_text,
      embedding::text AS embedding_text
    FROM "items"
    WHERE id = ${itemId}::uuid
  `;

  if (!sourceRows.length) {
    return { source: null, candidates: [] };
  }

  const source = sourceRows[0];
  const srcImageVec = source.image_embedding_text || null;
  const srcTextVec = source.text_embedding_text || source.embedding_text || null;

  const visualHits = new Map();
  const textHits = new Map();
  const lexicalHits = new Map();

  if (srcImageVec) {
    const visRows = await prisma.$queryRaw`
      SELECT
        candidate.id AS candidate_id,
        (1 - (candidate.image_embedding <=> ${srcImageVec}::vector))::float8 AS sim
      FROM "items" candidate
      WHERE candidate.type <> ${source.type}::"ItemType"
        AND candidate.status = 'open'
        AND candidate.quarantined = false
        AND candidate.user_id <> ${source.user_id}::uuid
        AND candidate.image_embedding IS NOT NULL
        AND (1 - (candidate.image_embedding <=> ${srcImageVec}::vector)) >= 0.35
      ORDER BY candidate.image_embedding <=> ${srcImageVec}::vector ASC
      LIMIT 20
    `;
    visRows.forEach((row, index) => {
      visualHits.set(row.candidate_id, { rank: index + 1, sim: Number(row.sim) });
    });
  }

  if (srcTextVec) {
    const txtRows = await prisma.$queryRaw`
      SELECT
        candidate.id AS candidate_id,
        (1 - (candidate.text_embedding <=> ${srcTextVec}::vector))::float8 AS sim
      FROM "items" candidate
      WHERE candidate.type <> ${source.type}::"ItemType"
        AND candidate.status = 'open'
        AND candidate.quarantined = false
        AND candidate.user_id <> ${source.user_id}::uuid
        AND candidate.text_embedding IS NOT NULL
        AND (1 - (candidate.text_embedding <=> ${srcTextVec}::vector)) >= 0.35
      ORDER BY candidate.text_embedding <=> ${srcTextVec}::vector ASC
      LIMIT 20
    `;
    txtRows.forEach((row, index) => {
      textHits.set(row.candidate_id, { rank: index + 1, sim: Number(row.sim) });
    });

    // Cross-modal fallback: if source has text_embedding but candidate only has image_embedding (or legacy embedding)
    if (!srcImageVec) {
      const crossRows = await prisma.$queryRaw`
        SELECT
          candidate.id AS candidate_id,
          (1 - (candidate.image_embedding <=> ${srcTextVec}::vector))::float8 AS sim
        FROM "items" candidate
        WHERE candidate.type <> ${source.type}::"ItemType"
          AND candidate.status = 'open'
          AND candidate.quarantined = false
          AND candidate.user_id <> ${source.user_id}::uuid
          AND candidate.image_embedding IS NOT NULL
          AND candidate.text_embedding IS NULL
          AND (1 - (candidate.image_embedding <=> ${srcTextVec}::vector)) >= 0.35
        ORDER BY candidate.image_embedding <=> ${srcTextVec}::vector ASC
        LIMIT 20
      `;
      crossRows.forEach((row, index) => {
        if (!textHits.has(row.candidate_id)) {
          textHits.set(row.candidate_id, { rank: index + 1, sim: Number(row.sim) });
        }
      });
    }
  }

  const titleText = String(source.title || '').trim();
  const descText = String(source.description || '').trim();
  if (titleText || descText) {
    const lexRows = await prisma.$queryRaw`
      SELECT
        candidate.id AS candidate_id,
        GREATEST(
          similarity(candidate.title, ${titleText}),
          similarity(candidate.description, ${descText}),
          similarity(candidate.title, ${descText}),
          similarity(candidate.description, ${titleText})
        )::float8 AS lex_score
      FROM "items" candidate
      WHERE candidate.type <> ${source.type}::"ItemType"
        AND candidate.status = 'open'
        AND candidate.quarantined = false
        AND candidate.user_id <> ${source.user_id}::uuid
        AND GREATEST(
          similarity(candidate.title, ${titleText}),
          similarity(candidate.description, ${descText}),
          similarity(candidate.title, ${descText}),
          similarity(candidate.description, ${titleText})
        ) > 0.12
      ORDER BY lex_score DESC
      LIMIT 20
    `;
    lexRows.forEach((row, index) => {
      lexicalHits.set(row.candidate_id, { rank: index + 1, sim: Number(row.lex_score) });
    });
  }

  const candidateIds = Array.from(
    new Set([...visualHits.keys(), ...textHits.keys(), ...lexicalHits.keys()])
  );

  if (!candidateIds.length) {
    return { source, candidates: [] };
  }

  const candidateRecords = await prisma.item.findMany({
    where: {
      id: { in: candidateIds },
      status: 'open',
      quarantined: false,
    },
    select: {
      id: true,
      type: true,
      category: true,
      location: true,
      zoneId: true,
      occurredAt: true,
      colorSignature: true,
    },
  });

  const sourceZoneId = resolveZoneId(source.zone_id, source.location);
  const availMax =
    ((srcImageVec ? WEIGHT_VISUAL : 0) +
      (srcTextVec ? WEIGHT_TEXT : 0) +
      WEIGHT_LEXICAL) /
    (RRF_K + 1);

  const scored = [];

  for (const cand of candidateRecords) {
    const vis = visualHits.get(cand.id) || null;
    const txt = textHits.get(cand.id) || null;
    const lex = lexicalHits.get(cand.id) || null;

    const rrfRaw =
      (vis ? WEIGHT_VISUAL / (RRF_K + vis.rank) : 0) +
      (txt ? WEIGHT_TEXT / (RRF_K + txt.rank) : 0) +
      (lex ? WEIGHT_LEXICAL / (RRF_K + lex.rank) : 0);

    const rrfNorm = availMax > 0 ? Math.min(1, rrfRaw / availMax) : 0;
    const semantic = Math.max(
      vis?.sim ?? 0,
      txt?.sim ?? 0,
      lex ? Math.min(0.85, lex.sim * 1.45) : 0
    );

    let score = 0.45 * rrfNorm + 0.55 * semantic;
    const matchReasons = [];

    if (vis && vis.sim >= 0.45) {
      matchReasons.push({
        code: 'visual',
        label: `Visual match ${Math.round(vis.sim * 100)}%`,
      });
    }
    if (txt && txt.sim >= 0.45) {
      matchReasons.push({
        code: 'text',
        label: `Text match ${Math.round(txt.sim * 100)}%`,
      });
    }
    if (lex && lex.sim > 0.12) {
      matchReasons.push({
        code: 'lexical',
        label: `Keyword similarity ${Math.round(Math.min(1, lex.sim) * 100)}%`,
      });
    }

    const candZoneId = resolveZoneId(cand.zoneId, cand.location);
    const zoneScore = getZoneDistanceScore(sourceZoneId, candZoneId);
    if (zoneScore > 0) {
      score += 0.06 * zoneScore;
      const zoneInfo = getCampusZone(candZoneId || sourceZoneId);
      matchReasons.push({
        code: 'zone',
        label:
          zoneScore === 1
            ? `Same zone (${zoneInfo?.name || candZoneId})`
            : `Near ${zoneInfo?.name || candZoneId}`,
      });
    }

    if (source.category === cand.category) {
      score += 0.05;
      matchReasons.push({
        code: 'category',
        label: `Same category (${cand.category})`,
      });
    }

    const colorSim = computeColorSimilarity(source.color_signature, cand.colorSignature);
    if (colorSim.conflict) {
      score = Math.min(1, score) - 0.2;
      matchReasons.push({
        code: 'color_conflict',
        label: 'Dominant color mismatch',
      });
    } else if (colorSim.score >= 0.75) {
      score += 0.08;
      matchReasons.push({
        code: 'color',
        label: colorSim.sharedColorName
          ? `Matching ${colorSim.sharedColorName} color`
          : 'Matching color signature',
      });
    }

    const lostOccurred = source.type === 'lost' ? source.occurred_at : cand.occurredAt;
    const foundOccurred = source.type === 'found' ? source.occurred_at : cand.occurredAt;
    if (lostOccurred && foundOccurred) {
      const diffMs = new Date(lostOccurred).getTime() - new Date(foundOccurred).getTime();
      if (diffMs > 24 * 60 * 60 * 1000) {
        score = Math.min(1, score) - 0.1;
        matchReasons.push({
          code: 'temporal_mismatch',
          label: 'Found timestamp precedes lost timestamp by >24h',
        });
      }
    }

    const finalScore = Number(Math.max(0, Math.min(1, score)).toFixed(4));
    if (finalScore >= threshold) {
      scored.push({
        candidateId: cand.id,
        similarityScore: finalScore,
        confidenceTier: deriveConfidenceTier(finalScore),
        matchReasons,
      });
    }
  }

  scored.sort((a, b) => b.similarityScore - a.similarityScore);

  return {
    source,
    candidates: scored.slice(0, limit),
  };
}

export async function findCandidateMatches(prisma, opts) {
  return findHybridCandidates(prisma, opts);
}

export async function upsertMatches(prisma, pairs) {
  const results = [];

  for (const {
    lostItemId,
    foundItemId,
    similarityScore,
    confidenceTier,
    matchReasons,
  } of pairs) {
    const resolvedTier = confidenceTier || deriveConfidenceTier(similarityScore);
    let record = await prisma.match.findUnique({
      where: {
        lostItemId_foundItemId: { lostItemId, foundItemId },
      },
      include: INTERNAL_MATCH_INCLUDE,
    });

    if (!record) {
      try {
        record = await prisma.match.create({
          data: {
            lostItemId,
            foundItemId,
            similarityScore,
            confidenceTier: resolvedTier,
            ...(matchReasons ? { matchReasons } : {}),
          },
          include: INTERNAL_MATCH_INCLUDE,
        });
        results.push(record);
        continue;
      } catch (err) {
        if (err?.code !== 'P2002') {
          throw err;
        }
        record = await prisma.match.findUnique({
          where: {
            lostItemId_foundItemId: { lostItemId, foundItemId },
          },
          include: INTERNAL_MATCH_INCLUDE,
        });
      }
    }

    if (record && similarityScore >= record.similarityScore) {
      record = await prisma.match.update({
        where: { id: record.id },
        data: {
          similarityScore,
          confidenceTier: resolvedTier,
          ...(matchReasons ? { matchReasons } : {}),
        },
        include: INTERNAL_MATCH_INCLUDE,
      });
    }

    if (record) {
      results.push(record);
    }
  }

  return results;
}

export async function markMatchesNotified(prisma, matchIds) {
  if (!matchIds.length) {
    return;
  }
  await prisma.match.updateMany({
    where: {
      id: { in: matchIds },
    },
    data: {
      notifiedAt: new Date(),
    },
  });
}

export async function listMatchesForUser(prisma, userId) {
  return prisma.match.findMany({
    where: {
      status: { not: 'dismissed' },
      OR: [{ lostItem: { userId } }, { foundItem: { userId } }],
    },
    orderBy: { similarityScore: 'desc' },
    include: SAFE_MATCH_INCLUDE,
  });
}

export async function listMatchesForItem(prisma, itemId) {
  return prisma.match.findMany({
    where: {
      status: { not: 'dismissed' },
      OR: [{ lostItemId: itemId }, { foundItemId: itemId }],
    },
    orderBy: { similarityScore: 'desc' },
    include: SAFE_MATCH_INCLUDE,
  });
}

export async function findMatchById(prisma, matchId) {
  return prisma.match.findUnique({
    where: { id: matchId },
    include: SAFE_MATCH_INCLUDE,
  });
}

export async function updateMatchStatus(prisma, matchId, status) {
  return prisma.match.update({
    where: { id: matchId },
    data: { status },
    include: SAFE_MATCH_INCLUDE,
  });
}
