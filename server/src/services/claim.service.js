import { AppError } from '../middleware/errorHandler.js';
import { dispatchEmail } from './email.service.js';
import {
  countClaimsByItemAndUser,
  createPendingClaim,
  findActiveClaimByItemAndUser,
  findClaimsByClaimantId,
  findClaimsByItemId,
  findClaimWithDetails,
  findItemWithOwner,
  lockItemRowForUpdate,
  updateItemStatus,
} from '../repositories/claim.repository.js';

function toSafeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    avatarUrl: user.avatarUrl,
  };
}

function toContactUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    avatarUrl: user.avatarUrl,
    email: user.email,
  };
}

function sanitizeClaimForFinder(claim) {
  return {
    ...claim,
    claimant:
      claim.status === 'approved'
        ? toContactUser(claim.claimant)
        : toSafeUser(claim.claimant),
  };
}

function sanitizeClaimForClaimant(claim) {
  return {
    ...claim,
    item: claim.item
      ? {
          ...claim.item,
          user:
            claim.status === 'approved'
              ? toContactUser(claim.item.user)
              : toSafeUser(claim.item.user),
        }
      : claim.item,
  };
}

export function createClaimService({ prisma, emailService, env }) {
  const isTestEnv = (env?.NODE_ENV ?? process.env.NODE_ENV) === 'test';
  async function createClaim({ itemId, claimantId, answer }) {
    const item = await findItemWithOwner(prisma, itemId);
    if (!item) {
      throw new AppError(404, 'ITEM_NOT_FOUND', 'Item not found');
    }

    if (item.type !== 'found') {
      throw new AppError(
        400,
        'CLAIMS_FOUND_ONLY',
        'Claims can only be submitted on found items'
      );
    }

    if (item.status !== 'open') {
      throw new AppError(
        409,
        'ITEM_NOT_OPEN',
        'This item is no longer open for claims'
      );
    }

    if (item.userId === claimantId) {
      throw new AppError(400, 'SELF_CLAIM_FORBIDDEN', 'You cannot claim your own item');
    }

    const existing = await findActiveClaimByItemAndUser(prisma, itemId, claimantId);
    if (existing) {
      throw new AppError(
        409,
        'DUPLICATE_CLAIM',
        'You already have an active claim for this item'
      );
    }

    const totalAttempts = await countClaimsByItemAndUser(prisma, itemId, claimantId);
    if (totalAttempts >= 3) {
      throw new AppError(
        429,
        'CLAIM_ATTEMPTS_EXCEEDED',
        'Maximum verification attempts (3) reached for this item'
      );
    }

    let claim;
    try {
      claim = await createPendingClaim(prisma, { itemId, claimantId, answer });
    } catch (err) {
      if (err?.code === 'P2002') {
        throw new AppError(
          409,
          'DUPLICATE_CLAIM',
          'You already have an active claim for this item'
        );
      }
      throw err;
    }

    if (emailService) {
      const notifyPromise = emailService.sendNewClaimNotification({
        toEmail: item.user.email,
        finderName: item.user.name,
        itemTitle: item.title,
        claimantName: claim.claimant.name,
        answer,
        itemId: item.id,
      });
      await dispatchEmail(notifyPromise, isTestEnv);
    }

    return {
      ...claim,
      claimant: toSafeUser(claim.claimant),
      item: claim.item ? { ...claim.item, user: toSafeUser(claim.item.user) } : claim.item,
    };
  }

  async function listClaimsForItem({ itemId, requesterId }) {
    const item = await findItemWithOwner(prisma, itemId);
    if (!item) {
      throw new AppError(404, 'ITEM_NOT_FOUND', 'Item not found');
    }
    if (item.userId !== requesterId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You can only view claims for your own items'
      );
    }

    const claims = await findClaimsByItemId(prisma, itemId);
    return claims.map(sanitizeClaimForFinder);
  }

  async function listMyClaims(claimantId) {
    const claims = await findClaimsByClaimantId(prisma, claimantId);
    return claims.map(sanitizeClaimForClaimant);
  }

  async function reviewClaim({ claimId, reviewerId, status }) {
    const txResult = await prisma.$transaction(async (tx) => {
      const claim = await findClaimWithDetails(tx, claimId);
      if (!claim) {
        throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');
      }
      if (claim.item.userId !== reviewerId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You can only review claims for your own items'
        );
      }

      const lockedItem = await lockItemRowForUpdate(tx, claim.itemId);
      const currentClaim = await tx.claim.findUnique({ where: { id: claimId } });

      if (
        !lockedItem ||
        lockedItem.status !== 'open' ||
        !currentClaim ||
        currentClaim.status !== 'pending'
      ) {
        throw new AppError(
          409,
          'CLAIM_CONFLICT',
          'Claim or item is no longer available for review'
        );
      }

      const reviewedAt = new Date();

      if (status === 'rejected') {
        const updated = await tx.claim.update({
          where: { id: claimId },
          data: { status: 'rejected', reviewedAt },
          include: {
            claimant: { select: { id: true, name: true, avatarUrl: true, email: true } },
            item: {
              include: {
                user: { select: { id: true, name: true, avatarUrl: true, email: true } },
              },
            },
          },
        });
        return { updated, displacedClaims: [] };
      }

      const updated = await tx.claim.update({
        where: { id: claimId },
        data: { status: 'approved', reviewedAt },
        include: {
          claimant: { select: { id: true, name: true, avatarUrl: true, email: true } },
          item: {
            include: {
              user: { select: { id: true, name: true, avatarUrl: true, email: true } },
            },
          },
        },
      });

      const displacedClaims = await tx.claim.findMany({
        where: {
          itemId: claim.itemId,
          id: { not: claimId },
          status: 'pending',
        },
        include: {
          claimant: { select: { id: true, name: true, email: true } },
        },
      });

      if (displacedClaims.length > 0) {
        await tx.claim.updateMany({
          where: {
            id: { in: displacedClaims.map((c) => c.id) },
          },
          data: { status: 'rejected', reviewedAt },
        });
      }

      await tx.item.update({
        where: { id: claim.itemId },
        data: { status: 'claimed' },
      });

      await tx.match.updateMany({
        where: {
          foundItemId: claim.itemId,
          status: 'suggested',
          lostItem: { userId: claim.claimantId },
        },
        data: { status: 'confirmed' },
      });

      await tx.match.updateMany({
        where: {
          foundItemId: claim.itemId,
          status: 'suggested',
          lostItem: { userId: { not: claim.claimantId } },
        },
        data: { status: 'dismissed' },
      });

      await tx.item.updateMany({
        where: {
          type: 'lost',
          status: 'open',
          userId: claim.claimantId,
          lostMatches: {
            some: {
              foundItemId: claim.itemId,
              status: { not: 'dismissed' },
            },
          },
        },
        data: { status: 'resolved' },
      });

      return { updated, displacedClaims };
    });

    const { updated, displacedClaims } = txResult;

    if (emailService) {
      let notifyPromise;
      if (status === 'approved') {
        notifyPromise = Promise.allSettled([
          emailService.sendClaimApprovedNotification({
            finder: updated.item.user,
            claimant: updated.claimant,
            item: updated.item,
          }),
          ...displacedClaims.map((displaced) =>
            emailService.sendClaimRejectedNotification({
              toEmail: displaced.claimant.email,
              claimantName: displaced.claimant.name,
              itemTitle: updated.item.title,
            })
          ),
        ]);
      } else {
        notifyPromise = emailService.sendClaimRejectedNotification({
          toEmail: updated.claimant.email,
          claimantName: updated.claimant.name,
          itemTitle: updated.item.title,
        });
      }

      await dispatchEmail(notifyPromise, isTestEnv);
    }

    return {
      ...updated,
      claimant:
        updated.status === 'approved'
          ? toContactUser(updated.claimant)
          : toSafeUser(updated.claimant),
      item: updated.item
        ? {
            ...updated.item,
            user:
              updated.status === 'approved'
                ? toContactUser(updated.item.user)
                : toSafeUser(updated.item.user),
          }
        : updated.item,
    };
  }

  async function resolveItem({ itemId, ownerId }) {
    const item = await findItemWithOwner(prisma, itemId);
    if (!item) {
      throw new AppError(404, 'ITEM_NOT_FOUND', 'Item not found');
    }
    if (item.userId !== ownerId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You can only resolve your own items'
      );
    }
    const canResolve =
      item.type === 'lost'
        ? item.status === 'open' || item.status === 'claimed'
        : item.status === 'claimed';

    if (!canResolve) {
      throw new AppError(
        409,
        'ITEM_NOT_CLAIMED',
        'Only claimed items can be marked resolved'
      );
    }

    return updateItemStatus(prisma, itemId, 'resolved');
  }

  return {
    createClaim,
    listClaimsForItem,
    listMyClaims,
    reviewClaim,
    resolveItem,
  };
}
