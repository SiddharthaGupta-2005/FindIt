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
    SELECT
      id,
      type,
      user_id,
      (embedding IS NOT NULL) AS has_embedding,
      embedding::text AS embedding_text
    FROM "items"
    WHERE id = ${itemId}::uuid
  `;

  if (!sourceRows.length || !sourceRows[0].has_embedding || !sourceRows[0].embedding_text) {
    return { source: sourceRows[0] ?? null, candidates: [] };
  }

  const source = sourceRows[0];
  const candidates = await prisma.$queryRaw`
    SELECT
      candidate.id AS candidate_id,
      (1 - (candidate.embedding <=> ${source.embedding_text}::vector))::float8 AS similarity_score
    FROM "items" candidate
    WHERE candidate.type <> ${source.type}::"ItemType"
      AND candidate.status = 'open'
      AND candidate.user_id <> ${source.user_id}::uuid
      AND candidate.embedding IS NOT NULL
      AND (1 - (candidate.embedding <=> ${source.embedding_text}::vector)) >= ${threshold}
    ORDER BY candidate.embedding <=> ${source.embedding_text}::vector ASC
    LIMIT ${limit}
  `;

  return {
    source,
    candidates: candidates.map((row) => ({
      candidateId: row.candidate_id,
      similarityScore: Number(row.similarity_score),
    })),
  };
}

export async function upsertMatches(prisma, pairs) {
  const results = [];

  for (const { lostItemId, foundItemId, similarityScore } of pairs) {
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

    if (record && similarityScore > record.similarityScore) {
      record = await prisma.match.update({
        where: { id: record.id },
        data: { similarityScore },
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
