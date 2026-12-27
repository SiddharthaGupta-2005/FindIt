import { AppError } from '../middleware/errorHandler.js';
import { findItemById } from '../repositories/item.repository.js';
import {
  findMatchById,
  listMatchesForItem as listMatchesForItemFromDb,
  listMatchesForUser,
  updateMatchStatus,
} from '../repositories/match.repository.js';

export function createMatchController({ prisma }) {
  async function listMyMatches(req, res, next) {
    try {
      const matches = await listMatchesForUser(prisma, req.user.id);
      return res.status(200).json({ matches });
    } catch (err) {
      return next(err);
    }
  }

  async function listItemMatches(req, res, next) {
    try {
      const item = await findItemById(prisma, req.params.id);
      if (!item) {
        return next(new AppError(404, 'ITEM_NOT_FOUND', 'Item not found'));
      }
      if (item.userId !== req.user.id) {
        return next(
          new AppError(403, 'FORBIDDEN', 'You can only view matches for your own items')
        );
      }
      const matches = await listMatchesForItemFromDb(prisma, item.id);
      return res.status(200).json({ matches });
    } catch (err) {
      return next(err);
    }
  }

  async function dismissMatch(req, res, next) {
    try {
      const existing = await findMatchById(prisma, req.params.id);
      if (!existing) {
        return next(new AppError(404, 'MATCH_NOT_FOUND', 'Match not found'));
      }

      const isParticipant =
        existing.lostItem.userId === req.user.id ||
        existing.foundItem.userId === req.user.id;
      if (!isParticipant) {
        return next(
          new AppError(403, 'FORBIDDEN', 'You can only dismiss your own matches')
        );
      }

      const match = await updateMatchStatus(prisma, existing.id, req.body.status);

      if (req.body.dismissReason) {
        await prisma.matchFeedback.create({
          data: {
            matchId: existing.id,
            userId: req.user.id,
            reason: req.body.dismissReason,
          },
        });
      }

      return res.status(200).json({ match });
    } catch (err) {
      return next(err);
    }
  }

  return {
    listMyMatches,
    listItemMatches,
    dismissMatch,
  };
}
