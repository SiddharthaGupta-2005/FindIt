import {
  findCandidateMatches,
  markMatchesNotified,
  upsertMatches,
} from '../repositories/match.repository.js';

export function createMatchingService({ prisma, emailService, env }) {
  async function runMatchingForItem(itemId) {
    try {
      const { source, candidates } = await findCandidateMatches(prisma, {
        itemId,
        threshold: env.MATCH_SIMILARITY_THRESHOLD,
        limit: env.MATCH_MAX_RESULTS,
      });

      if (!source || candidates.length === 0) {
        return [];
      }

      const pairs = candidates.map(({ candidateId, similarityScore }) =>
        source.type === 'lost'
          ? { lostItemId: source.id, foundItemId: candidateId, similarityScore }
          : { lostItemId: candidateId, foundItemId: source.id, similarityScore }
      );

      const matches = await upsertMatches(prisma, pairs);
      const unnotified = matches.filter((m) => m.notifiedAt === null);

      if (unnotified.length > 0 && emailService) {
        const notifiedIds = [];

        for (const match of unnotified) {
          const { lostItem, foundItem, similarityScore } = match;
          await Promise.all([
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
          ]);
          notifiedIds.push(match.id);
        }

        await markMatchesNotified(prisma, notifiedIds);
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
