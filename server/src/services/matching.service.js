import {
  findCandidateMatches,
  markMatchesNotified,
  upsertMatches,
} from '../repositories/match.repository.js';
import { dispatchEmail } from './email.service.js';

export function createMatchingService({ prisma, emailService, env }) {
  async function runMatchingForItem(itemId, { linkedLostItemId } = {}) {
    try {
      const { source, candidates } = await findCandidateMatches(prisma, {
        itemId,
        threshold: env.MATCH_SIMILARITY_THRESHOLD,
        limit: env.MATCH_MAX_RESULTS,
      });

      if (!source) {
        return [];
      }

      const pairMap = new Map();
      for (const { candidateId, similarityScore } of candidates) {
        const pair =
          source.type === 'lost'
            ? { lostItemId: source.id, foundItemId: candidateId, similarityScore }
            : { lostItemId: candidateId, foundItemId: source.id, similarityScore };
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

        await markMatchesNotified(
          prisma,
          unnotified.map((m) => m.id)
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
