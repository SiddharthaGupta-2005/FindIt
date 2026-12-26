export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
};

export async function createItemWithEmbedding(prisma, itemData, embedding) {
  return prisma.$transaction(async (tx) => {
    const created = await tx.item.create({
      data: itemData,
      include: {
        user: { select: SAFE_USER_SELECT },
      },
    });

    if (Array.isArray(embedding) && embedding.length === 512) {
      const vectorLiteral = `[${embedding.join(',')}]`;
      await tx.$executeRaw`
        UPDATE "items"
        SET "embedding" = ${vectorLiteral}::vector
        WHERE "id" = ${created.id}::uuid
      `;
    }

    return created;
  });
}

export async function listItems(
  prisma,
  { type, category, status, q, page = 1, limit = 20 } = {}
) {
  const where = {};

  if (type) {
    where.type = type;
  }

  if (category) {
    where.category = { equals: category, mode: 'insensitive' };
  }

  if (!status || status === 'open') {
    where.status = 'open';
  } else if (status !== 'all') {
    where.status = status;
  }

  if (q && q.trim()) {
    const term = q.trim();
    where.OR = [
      { title: { contains: term, mode: 'insensitive' } },
      { description: { contains: term, mode: 'insensitive' } },
      { location: { contains: term, mode: 'insensitive' } },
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
