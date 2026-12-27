import { AppError } from '../middleware/errorHandler.js';
import { dispatchEmail } from './email.service.js';
import { createHandoffCrypto } from './handoffCrypto.service.js';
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

function stripInternalClaimFields(claim) {
  const { handoffCodeHash: _hash, handoffCodeEnc: _enc, ...rest } = claim;
  return rest;
}

function sanitizeClaimForFinder(claim) {
  const clean = stripInternalClaimFields(claim);
  return {
    ...clean,
    claimant:
      clean.status === 'approved'
        ? toContactUser(clean.claimant)
        : toSafeUser(clean.claimant),
    item: clean.item
      ? {
          ...clean.item,
          user:
            clean.status === 'approved'
              ? toContactUser(clean.item.user)
              : toSafeUser(clean.item.user),
        }
      : clean.item,
  };
}

function sanitizeClaimForClaimant(claim, handoffCrypto) {
  const rawEnc = claim.handoffCodeEnc;
  const clean = stripInternalClaimFields(claim);
  const handoffCode =
    clean.status === 'approved' && rawEnc && handoffCrypto
      ? handoffCrypto.decryptPin(rawEnc)
      : undefined;

  return {
    ...clean,
    ...(clean.claimant ? { claimant: toSafeUser(clean.claimant) } : {}),
    ...(handoffCode ? { handoffCode } : {}),
    item: clean.item
      ? {
          ...clean.item,
          user:
            clean.status === 'approved'
              ? toContactUser(clean.item.user)
              : toSafeUser(clean.item.user),
        }
      : clean.item,
  };
}

export function createClaimService({ prisma, emailService, notificationService = null, env }) {
  const isTestEnv = (env?.NODE_ENV ?? process.env.NODE_ENV) === 'test';
  const handoffCrypto = createHandoffCrypto(env || process.env);

  async function safeNotify(payload) {
    if (!notificationService?.notifyUser) return;
    try {
      await notificationService.notifyUser(prisma, payload);
    } catch (err) {
      if (!isTestEnv) {
        console.error('Notification error:', err);
      }
    }
  }

  async function createClaim({ itemId, claimantId, answer }) {
    const item = await findItemWithOwner(prisma, itemId);
    if (!item) {
      throw new AppError(404, 'ITEM_NOT_FOUND', 'Item not found');
    }

    if (item.quarantined) {
      throw new AppError(
        409,
        'ITEM_QUARANTINED',
        'This item is currently under moderation review and cannot be claimed'
      );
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

    await prisma.itemEvent
      .create({
        data: {
          itemId: item.id,
          actorId: claimantId,
          eventType: 'CLAIM_SUBMITTED',
          metadata: { claimId: claim.id },
        },
      })
      .catch(() => {});

    await safeNotify({
      userId: item.userId,
      type: 'NEW_CLAIM',
      title: `New claim on "${item.title}"`,
      body: `${claim.claimant.name} submitted a verification answer.`,
      link: `/items/${item.id}`,
    });

    if (emailService?.sendNewClaimNotification) {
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

    return sanitizeClaimForClaimant(claim, handoffCrypto);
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
    return claims.map((claim) => sanitizeClaimForClaimant(claim, handoffCrypto));
  }

  async function requestClarification({ claimId, finderId, question }) {
    const updated = await prisma.$transaction(async (tx) => {
      const claim = await findClaimWithDetails(tx, claimId);
      if (!claim) {
        throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');
      }
      if (claim.item.userId !== finderId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You can only request clarification for claims on your own items'
        );
      }
      if (claim.status !== 'pending' || claim.clarificationQuestion !== null) {
        throw new AppError(
          409,
          'CLARIFICATION_CONFLICT',
          'Only one blind clarification round is allowed on a pending claim'
        );
      }

      const next = await tx.claim.update({
        where: { id: claimId },
        data: {
          status: 'needs_info',
          clarificationQuestion: question,
          clarificationRequestedAt: new Date(),
        },
        include: {
          claimant: { select: { id: true, name: true, avatarUrl: true, email: true } },
          item: {
            include: {
              user: { select: { id: true, name: true, avatarUrl: true, email: true } },
            },
          },
        },
      });

      await tx.itemEvent.create({
        data: {
          itemId: claim.itemId,
          actorId: finderId,
          eventType: 'CLAIM_CLARIFICATION_REQUESTED',
          metadata: { claimId },
        },
      });

      return next;
    });

    await safeNotify({
      userId: updated.claimantId,
      type: 'CLARIFICATION_REQUESTED',
      title: `Clarification requested for "${updated.item.title}"`,
      body: question,
      link: `/items/${updated.itemId}`,
    });

    if (emailService?.sendClarificationRequestedNotification) {
      const notifyPromise = emailService.sendClarificationRequestedNotification({
        toEmail: updated.claimant.email,
        claimantName: updated.claimant.name,
        itemTitle: updated.item.title,
        question,
        itemId: updated.itemId,
      });
      await dispatchEmail(notifyPromise, isTestEnv);
    }

    return sanitizeClaimForFinder(updated);
  }

  async function replyClarification({ claimId, claimantId, answer }) {
    const updated = await prisma.$transaction(async (tx) => {
      const claim = await findClaimWithDetails(tx, claimId);
      if (!claim) {
        throw new AppError(404, 'CLAIM_NOT_FOUND', 'Claim not found');
      }
      if (claim.claimantId !== claimantId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'You can only reply to clarification requests on your own claims'
        );
      }
      if (claim.status !== 'needs_info' || claim.clarificationAnswer !== null) {
        throw new AppError(
          409,
          'CLARIFICATION_CONFLICT',
          'This claim is not awaiting a clarification reply'
        );
      }

      const next = await tx.claim.update({
        where: { id: claimId },
        data: {
          status: 'pending',
          clarificationAnswer: answer,
        },
        include: {
          claimant: { select: { id: true, name: true, avatarUrl: true, email: true } },
          item: {
            include: {
              user: { select: { id: true, name: true, avatarUrl: true, email: true } },
            },
          },
        },
      });

      await tx.itemEvent.create({
        data: {
          itemId: claim.itemId,
          actorId: claimantId,
          eventType: 'CLAIM_CLARIFICATION_REPLIED',
          metadata: { claimId },
        },
      });

      return next;
    });

    await safeNotify({
      userId: updated.item.userId,
      type: 'CLARIFICATION_REPLIED',
      title: `Clarification reply for "${updated.item.title}"`,
      body: `${updated.claimant.name} replied to your follow-up question.`,
      link: `/items/${updated.itemId}`,
    });

    if (emailService?.sendClarificationRepliedNotification) {
      const notifyPromise = emailService.sendClarificationRepliedNotification({
        toEmail: updated.item.user.email,
        finderName: updated.item.user.name,
        claimantName: updated.claimant.name,
        itemTitle: updated.item.title,
        answer,
        itemId: updated.itemId,
      });
      await dispatchEmail(notifyPromise, isTestEnv);
    }

    return sanitizeClaimForClaimant(updated, handoffCrypto);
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

      const pin = handoffCrypto.generateHandoffPin();
      const handoffCodeHash = handoffCrypto.hashHandoffPin(claimId, pin);
      const handoffCodeEnc = handoffCrypto.encryptPin(pin);

      const updated = await tx.claim.update({
        where: { id: claimId },
        data: {
          status: 'approved',
          reviewedAt,
          handoffCodeHash,
          handoffCodeEnc,
        },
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
          status: { in: ['pending', 'needs_info'] },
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

      await tx.itemEvent.create({
        data: {
          itemId: claim.itemId,
          actorId: reviewerId,
          eventType: 'CLAIM_APPROVED',
          metadata: { claimId },
        },
      });

      return { updated, displacedClaims };
    });

    const { updated, displacedClaims } = txResult;

    if (status === 'approved') {
      await safeNotify({
        userId: updated.claimantId,
        type: 'CLAIM_APPROVED',
        title: `Claim approved for "${updated.item.title}"`,
        body: 'Contact unlocked and your 6-digit handoff PIN is ready.',
        link: `/items/${updated.itemId}`,
      });
    } else {
      await safeNotify({
        userId: updated.claimantId,
        type: 'CLAIM_REJECTED',
        title: `Claim update for "${updated.item.title}"`,
        body: 'Your verification answer was not approved.',
        link: `/items/${updated.itemId}`,
      });
    }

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

    const clean = stripInternalClaimFields(updated);
    return {
      ...clean,
      claimant:
        clean.status === 'approved'
          ? toContactUser(clean.claimant)
          : toSafeUser(clean.claimant),
      item: clean.item
        ? {
            ...clean.item,
            user:
              clean.status === 'approved'
                ? toContactUser(clean.item.user)
                : toSafeUser(clean.item.user),
          }
        : clean.item,
    };
  }

  async function confirmHandoff({ itemId, finderId, code }) {
    const txResult = await prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT id, user_id, status
        FROM "items"
        WHERE id = ${itemId}::uuid
        FOR UPDATE
      `;
      const lockedItem = rows[0] ?? null;
      if (!lockedItem) {
        throw new AppError(404, 'ITEM_NOT_FOUND', 'Item not found');
      }
      if (lockedItem.user_id !== finderId) {
        throw new AppError(
          403,
          'FORBIDDEN',
          'Only the item finder can confirm physical handoff'
        );
      }
      if (lockedItem.status !== 'claimed') {
        throw new AppError(
          409,
          'ITEM_NOT_CLAIMED',
          'Item must be in claimed state before confirming handoff'
        );
      }

      const approvedClaim = await tx.claim.findFirst({
        where: { itemId, status: 'approved' },
      });

      if (!approvedClaim) {
        throw new AppError(
          409,
          'CLAIM_NOT_APPROVED',
          'No approved claim found for this item'
        );
      }

      if (approvedClaim.handoffAttempts >= 5) {
        return { outcome: 'locked' };
      }

      const valid = handoffCrypto.verifyHandoffPin(
        approvedClaim.id,
        code,
        approvedClaim.handoffCodeHash
      );

      if (!valid) {
        const incremented = await tx.claim.update({
          where: { id: approvedClaim.id },
          data: { handoffAttempts: { increment: 1 } },
        });
        return {
          outcome: 'invalid',
          attempts: incremented.handoffAttempts,
        };
      }

      await tx.claim.update({
        where: { id: approvedClaim.id },
        data: { handoffVerifiedAt: new Date() },
      });

      const resolvedItem = await tx.item.update({
        where: { id: itemId },
        data: { status: 'resolved' },
        include: {
          user: { select: { id: true, name: true, avatarUrl: true } },
        },
      });

      await tx.itemEvent.create({
        data: {
          itemId,
          actorId: finderId,
          eventType: 'HANDOFF_VERIFIED',
          metadata: { claimId: approvedClaim.id },
        },
      });

      return {
        outcome: 'verified',
        item: resolvedItem,
        claimantId: approvedClaim.claimantId,
      };
    });

    if (txResult.outcome === 'locked') {
      throw new AppError(
        429,
        'HANDOFF_LOCKED',
        'Maximum handoff verification attempts (5) exceeded'
      );
    }

    if (txResult.outcome === 'invalid') {
      const remaining = Math.max(0, 5 - txResult.attempts);
      throw new AppError(
        400,
        'INVALID_HANDOFF_CODE',
        `Invalid handoff code (${remaining} attempts remaining)`
      );
    }

    await Promise.all([
      safeNotify({
        userId: finderId,
        type: 'HANDOFF_VERIFIED',
        title: `Handoff confirmed for "${txResult.item.title}"`,
        body: 'Item marked resolved after 6-digit PIN verification.',
        link: `/items/${itemId}`,
      }),
      safeNotify({
        userId: txResult.claimantId,
        type: 'HANDOFF_VERIFIED',
        title: `Handoff completed for "${txResult.item.title}"`,
        body: 'The finder verified your handoff PIN and resolved the post.',
        link: `/items/${itemId}`,
      }),
    ]);

    return { item: txResult.item, verified: true };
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
    requestClarification,
    replyClarification,
    reviewClaim,
    confirmHandoff,
    resolveItem,
  };
}
