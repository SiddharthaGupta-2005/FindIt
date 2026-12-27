import { computeColorSimilarity } from '../services/color.service.js';

export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
};

function toVectorLiteral(vec) {
  return Array.isArray(vec) && vec.length === 512 ? `[${vec.join(',')}]` : null;
}

async function persistVectorColumns(tx, itemId, { embedding, imageEmbedding, textEmbedding }) {
  const embLit = toVectorLiteral(embedding);
  const imgLit = toVectorLiteral(imageEmbedding);
  const txtLit = toVectorLiteral(textEmbedding);

  if (embLit) {
    await tx.$executeRaw`
      UPDATE "items"
      SET "embedding" = ${embLit}::vector
      WHERE "id" = ${itemId}::uuid
    `;
  }
  if (imgLit) {
    await tx.$executeRaw`
      UPDATE "items"
      SET "image_embedding" = ${imgLit}::vector
      WHERE "id" = ${itemId}::uuid
    `;
  }
  if (txtLit) {
    await tx.$executeRaw`
      UPDATE "items"
      SET "text_embedding" = ${txtLit}::vector
      WHERE "id" = ${itemId}::uuid
    `;
  }
}

export async function createItemWithEmbedding(prisma, itemData, vectorsOrArray) {
  const vectors = Array.isArray(vectorsOrArray)
    ? {
        embedding: vectorsOrArray,
        imageEmbedding: itemData.imageUrl ? vectorsOrArray : null,
        textEmbedding: itemData.imageUrl ? null : vectorsOrArray,
      }
    : vectorsOrArray || {};

  return prisma.$transaction(async (tx) => {
    const created = await tx.item.create({
      data: itemData,
      include: {
        user: { select: SAFE_USER_SELECT },
      },
    });

    await persistVectorColumns(tx, created.id, {
      embedding: vectors.embedding ?? vectors.imageEmbedding ?? vectors.textEmbedding ?? null,
      imageEmbedding: vectors.imageEmbedding ?? null,
      textEmbedding: vectors.textEmbedding ?? null,
    });

    return created;
  });
}

export async function updateItemEmbeddings(
  prisma,
  itemId,
  {
    imageEmbedding = null,
    textEmbedding = null,
    embedding = null,
    colorSignature = undefined,
    zoneId = undefined,
    embeddingStatus = 'ready',
    embeddingError = null,
  }
) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.item.update({
      where: { id: itemId },
      data: {
        embeddingStatus,
        embeddingError,
        ...(colorSignature !== undefined ? { colorSignature } : {}),
        ...(zoneId !== undefined ? { zoneId } : {}),
      },
      include: {
        user: { select: SAFE_USER_SELECT },
      },
    });

    await persistVectorColumns(tx, itemId, {
      embedding: embedding ?? imageEmbedding ?? textEmbedding ?? null,
      imageEmbedding,
      textEmbedding,
    });

    return updated;
  });
}

export async function listItems(
  prisma,
  { type, category, status, zoneId, q, page = 1, limit = 20 } = {}
) {
  const where = {
    quarantined: false,
  };

  if (type) {
    where.type = type;
  }

  if (category) {
    where.category = { equals: category, mode: 'insensitive' };
  }

  if (zoneId) {
    where.zoneId = zoneId;
  }

  if (!status || status === 'open') {
    where.status = 'open';
  } else if (status !== 'all') {
    where.status = status;
  }

  if (q && q.trim()) {
    const term = q.trim();
    const trgmMatches = await prisma.$queryRaw`
      SELECT id
      FROM "items"
      WHERE "quarantined" = false
        AND GREATEST(
          similarity("title", ${term}),
          similarity("description", ${term}),
          similarity("location", ${term})
        ) > 0.18
      LIMIT 100
    `;
    const trgmIds = trgmMatches.map((row) => row.id);

    where.OR = [
      { title: { contains: term, mode: 'insensitive' } },
      { description: { contains: term, mode: 'insensitive' } },
      { location: { contains: term, mode: 'insensitive' } },
      ...(trgmIds.length > 0 ? [{ id: { in: trgmIds } }] : []),
    ];
  }

  const skip = (page - 1) * limit;

  const [items, total] = await prisma.$transaction([
    prisma.item.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: SAFE_USER_SELECT },
      },
    }),
    prisma.item.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    },
  };
}

export async function listItemsByUser(prisma, userId) {
  return prisma.item.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: {
      user: { select: SAFE_USER_SELECT },
    },
  });
}

export async function findItemById(prisma, id) {
  return prisma.item.findUnique({
    where: { id },
    include: {
      user: { select: SAFE_USER_SELECT },
    },
  });
}

export async function deleteItem(prisma, id) {
  return prisma.item.delete({
    where: { id },
  });
}

export async function updateItemForEdit(prisma, id, data) {
  return prisma.item.update({
    where: { id },
    data: {
      ...data,
      embeddingStatus: 'pending',
      embeddingError: null,
    },
    include: {
      user: { select: SAFE_USER_SELECT },
    },
  });
}

export async function findItemTimeline(prisma, itemId) {
  return prisma.itemEvent.findMany({
    where: { itemId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      itemId: true,
      actorId: true,
      eventType: true,
      metadata: true,
      createdAt: true,
      actor: { select: SAFE_USER_SELECT },
    },
  });
}

export async function findVisualSearchCandidates(
  prisma,
  { imageEmbedding, colorSignature = [], limit = 10 }
) {
  const vecLiteral = toVectorLiteral(imageEmbedding);
  if (!vecLiteral) {
    return [];
  }

  const rows = await prisma.$queryRaw`
    SELECT
      id,
      (1 - (image_embedding <=> ${vecLiteral}::vector))::float8 AS sim
    FROM "items"
    WHERE status = 'open'
      AND quarantined = false
      AND image_embedding IS NOT NULL
    ORDER BY image_embedding <=> ${vecLiteral}::vector ASC
    LIMIT 20
  `;

  if (!rows.length) {
    return [];
  }

  const simById = new Map(rows.map((r) => [r.id, Number(r.sim)]));
  const items = await prisma.item.findMany({
    where: {
      id: { in: rows.map((r) => r.id) },
      status: 'open',
      quarantined: false,
    },
    include: {
      user: { select: SAFE_USER_SELECT },
    },
  });

  const ranked = items.map((item) => {
    let score = simById.get(item.id) ?? 0;
    if (colorSignature?.length && Array.isArray(item.colorSignature)) {
      const colorSim = computeColorSimilarity(colorSignature, item.colorSignature);
      if (colorSim.conflict) {
        score = Math.min(1, score) - 0.2;
      } else if (colorSim.score >= 0.75) {
        score += 0.08;
      }
    }
    return {
      ...item,
      similarityScore: Number(Math.max(0, Math.min(1, score)).toFixed(4)),
    };
  });

  ranked.sort((a, b) => b.similarityScore - a.similarityScore);
  return ranked.slice(0, limit);
}
