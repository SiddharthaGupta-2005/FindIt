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

export async function findCandidateMatches(prisma, { itemId, threshold, limit }) {
  const sourceRows = await prisma.$queryRaw`
    SELECT id, type, user_id, (embedding IS NOT NULL) AS has_embedding
    FROM "items"
    WHERE id = ${itemId}::uuid
  `;

  if (!sourceRows.length || !sourceRows[0].has_embedding) {
    return { source: sourceRows[0] ?? null, candidates: [] };
  }

  const candidates = await prisma.$queryRaw`
    SELECT
      candidate.id AS candidate_id,
      (1 - (candidate.embedding <=> source.embedding))::float8 AS similarity_score
    FROM "items" source
    JOIN "items" candidate
      ON candidate.type <> source.type
     AND candidate.status = 'open'
     AND candidate.user_id <> source.user_id
     AND candidate.embedding IS NOT NULL
    WHERE source.id = ${itemId}::uuid
      AND (1 - (candidate.embedding <=> source.embedding)) >= ${threshold}
    ORDER BY candidate.embedding <=> source.embedding ASC
    LIMIT ${limit}
  `;

  return {
    source: sourceRows[0],
    candidates: candidates.map((row) => ({
      candidateId: row.candidate_id,
      similarityScore: Number(row.similarity_score),
    })),
  };
}

export async function upsertMatches(prisma, pairs) {
  const results = [];

  for (const { lostItemId, foundItemId, similarityScore } of pairs) {
    const existing = await prisma.match.findUnique({
      where: {
        lostItemId_foundItemId: { lostItemId, foundItemId },
      },
      include: INTERNAL_MATCH_INCLUDE,
    });

    if (existing) {
      if (similarityScore > existing.similarityScore) {
        const updated = await prisma.match.update({
          where: { id: existing.id },
          data: { similarityScore },
          include: INTERNAL_MATCH_INCLUDE,
        });
        results.push(updated);
      } else {
        results.push(existing);
      }
      continue;
    }

    const created = await prisma.match.create({
      data: {
        lostItemId,
        foundItemId,
        similarityScore,
      },
      include: INTERNAL_MATCH_INCLUDE,
    });
    results.push(created);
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
