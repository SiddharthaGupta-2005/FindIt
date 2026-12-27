import {
  deriveConfidenceTier,
  findHybridCandidates,
  markMatchesNotified,
  upsertMatches,
} from '../repositories/match.repository.js';
import { dispatchEmail } from './email.service.js';

export function createMatchingService({
  prisma,
  emailService,
  notificationService = null,
  env,
}) {
  async function runMatchingForItem(itemId, { linkedLostItemId } = {}) {
    try {
      const { source, candidates } = await findHybridCandidates(prisma, {
        itemId,
        threshold: env.MATCH_SIMILARITY_THRESHOLD,
        limit: env.MATCH_MAX_RESULTS,
      });

      if (!source) {
        return [];
      }

      const pairMap = new Map();
      for (const {
        candidateId,
        similarityScore,
        confidenceTier,
        matchReasons,
      } of candidates) {
        const pair =
          source.type === 'lost'
            ? {
                lostItemId: source.id,
                foundItemId: candidateId,
                similarityScore,
                confidenceTier,
                matchReasons,
              }
            : {
                lostItemId: candidateId,
                foundItemId: source.id,
                similarityScore,
                confidenceTier,
                matchReasons,
              };
        pairMap.set(`${pair.lostItemId}:${pair.foundItemId}`, pair);
      }

      if (linkedLostItemId && source.type === 'found') {
        const linkedLost = await prisma.item.findUnique({
          where: { id: linkedLostItemId },
          select: { id: true, type: true, status: true, userId: true },
        });
        if (
          linkedLost &&
          linkedLost.type === 'lost' &&
          linkedLost.status === 'open' &&
          linkedLost.userId !== source.user_id
        ) {
          const key = `${linkedLost.id}:${source.id}`;
          if (!pairMap.has(key)) {
            pairMap.set(key, {
              lostItemId: linkedLost.id,
              foundItemId: source.id,
              similarityScore: 1,
              confidenceTier: deriveConfidenceTier(1),
              matchReasons: [{ code: 'direct_link', label: 'Linked from lost report' }],
            });
          }
        }
      }

      const pairs = Array.from(pairMap.values());
      if (pairs.length === 0) {
        return [];
      }

      const matches = await upsertMatches(prisma, pairs);
      const unnotified = matches.filter((m) => m.notifiedAt === null);

      if (unnotified.length > 0) {
        await prisma.itemEvent
          .create({
            data: {
              itemId: source.id,
              actorId: source.user_id,
              eventType: 'MATCH_SUGGESTED',
              metadata: {
                matchIds: unnotified.map((m) => m.id),
                count: unnotified.length,
              },
            },
          })
          .catch(() => {});
      }

      if (unnotified.length > 0) {
        const notificationsToCreate = unnotified.flatMap(
          ({ lostItem, foundItem, similarityScore }) => {
            const pct = Math.round(similarityScore * 100);
            return [
              {
                userId: lostItem.userId,
                type: 'MATCH_SUGGESTED',
                title: `${pct}% match found for "${lostItem.title}"`,
                body: `${foundItem.title} at ${foundItem.location}`,
                link: `/items/${foundItem.id}`,
              },
              {
                userId: foundItem.userId,
                type: 'MATCH_SUGGESTED',
                title: `${pct}% match found for "${foundItem.title}"`,
                body: `${lostItem.title} at ${lostItem.location}`,
                link: `/items/${lostItem.id}`,
              },
            ];
          }
        );

        await Promise.allSettled(
          notificationsToCreate.map(async (payload) => {
            const created = await prisma.notification.create({ data: payload });
            if (notificationService?.pushToUser) {
              notificationService.pushToUser(payload.userId, created);
            } else if (typeof process.send === 'function') {
              try {
                process.send({
                  type: 'NOTIFICATION_CREATED',
                  userId: payload.userId,
                  notification: created,
                });
              } catch {
                // Ignore closed IPC channel
              }
            }
          })
        );

        await markMatchesNotified(
          prisma,
          unnotified.map((m) => m.id)
        );
      }

      if (unnotified.length > 0 && emailService) {
        const notifyPromise = Promise.allSettled(
          unnotified.flatMap(({ lostItem, foundItem, similarityScore }) => [
            emailService.sendMatchNotification({
              toEmail: lostItem.user.email,
              recipientName: lostItem.user.name,
              ownItem: lostItem,
              matchedItem: foundItem,
              similarityScore,
            }),
            emailService.sendMatchNotification({
              toEmail: foundItem.user.email,
              recipientName: foundItem.user.name,
              ownItem: foundItem,
              matchedItem: lostItem,
              similarityScore,
            }),
          ])
        );

        await dispatchEmail(notifyPromise, env?.NODE_ENV === 'test');
      }

      return matches;
    } catch (err) {
      if (env.NODE_ENV !== 'test') {
        console.error('Matching error for item', itemId, err);
      }
      return [];
    }
  }

  return { runMatchingForItem };
}
