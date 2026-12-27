export const SAFE_USER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
};

export const CONTACT_USER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
  email: true,
};

export async function findItemWithOwner(prisma, itemId) {
  return prisma.item.findUnique({
    where: { id: itemId },
    include: {
      user: { select: CONTACT_USER_SELECT },
    },
  });
}

export async function findActiveClaimByItemAndUser(prisma, itemId, claimantId) {
  return prisma.claim.findFirst({
    where: {
      itemId,
      claimantId,
      status: { in: ['pending', 'needs_info', 'approved'] },
    },
  });
}

export async function countClaimsByItemAndUser(prisma, itemId, claimantId) {
  return prisma.claim.count({
    where: {
      itemId,
      claimantId,
    },
  });
}

export async function createPendingClaim(prisma, { itemId, claimantId, answer }) {
  return prisma.claim.create({
    data: {
      itemId,
      claimantId,
      answer,
      status: 'pending',
    },
    include: {
      claimant: { select: SAFE_USER_SELECT },
      item: {
        include: {
          user: { select: SAFE_USER_SELECT },
        },
      },
    },
  });
}

export async function findClaimsByItemId(prisma, itemId) {
  return prisma.claim.findMany({
    where: { itemId },
    orderBy: { createdAt: 'desc' },
    include: {
      claimant: { select: CONTACT_USER_SELECT },
    },
  });
}

export async function findClaimsByClaimantId(prisma, claimantId) {
  return prisma.claim.findMany({
    where: { claimantId },
    orderBy: { createdAt: 'desc' },
    include: {
      item: {
        include: {
          user: { select: CONTACT_USER_SELECT },
        },
      },
    },
  });
}

export async function findClaimWithDetails(tx, claimId) {
  return tx.claim.findUnique({
    where: { id: claimId },
    include: {
      item: {
        include: {
          user: { select: CONTACT_USER_SELECT },
        },
      },
      claimant: { select: CONTACT_USER_SELECT },
    },
  });
}

export async function lockItemRowForUpdate(tx, itemId) {
  const rows = await tx.$queryRaw`
    SELECT id, status
    FROM "items"
    WHERE id = ${itemId}::uuid
    FOR UPDATE
  `;
  return rows[0] ?? null;
}

export async function updateItemStatus(prisma, itemId, status) {
  return prisma.item.update({
    where: { id: itemId },
    data: { status },
    include: {
      user: { select: SAFE_USER_SELECT },
    },
  });
}
