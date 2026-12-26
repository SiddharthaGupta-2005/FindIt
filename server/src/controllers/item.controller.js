import { AppError } from '../middleware/errorHandler.js';
import {
  createItemWithEmbedding,
  deleteItem as deleteItemById,
  findItemById,
  listItems as listItemsFromDb,
  listItemsByUser,
} from '../repositories/item.repository.js';

export function createItemController({
  prisma,
  imageUploader,
  embeddingService,
  matchingService,
  env,
}) {
  async function createItem(req, res, next) {
    let uploadedPublicId = null;

    try {
      const {
        type,
        title,
        description,
        category,
        location,
        verificationQuestion,
        lostItemId,
      } = req.body;

      let imageUrl = null;
      let imagePublicId = null;
      let embedding = null;

      if (req.file) {
        const mimeType = req.file.detectedMimeType || req.file.mimetype;
        const [uploadSettled, embedSettled] = await Promise.allSettled([
          imageUploader.uploadImageBuffer(req.file.buffer),
          embeddingService.embedImageBuffer(req.file.buffer, mimeType),
        ]);

        if (uploadSettled.status === 'fulfilled') {
          imageUrl = uploadSettled.value.imageUrl;
          imagePublicId = uploadSettled.value.imagePublicId;
          uploadedPublicId = imagePublicId;
        }

        if (uploadSettled.status === 'rejected') {
          throw uploadSettled.reason;
        }
        if (embedSettled.status === 'rejected') {
          throw embedSettled.reason;
        }

        embedding = embedSettled.value;
      } else {
        const text = `${title}. ${description}. Category: ${category}`;
        embedding = await embeddingService.embedText(text);
      }

      const item = await createItemWithEmbedding(
        prisma,
        {
          userId: req.user.id,
          type,
          title,
          description,
          category,
          location,
          verificationQuestion: verificationQuestion ?? null,
          imageUrl,
          imagePublicId,
        },
        embedding
      );

      if (matchingService) {
        await matchingService.runMatchingForItem(item.id, {
          linkedLostItemId: type === 'found' ? lostItemId : undefined,
        });
      }

      return res.status(201).json({ item });
    } catch (err) {
      if (uploadedPublicId) {
        try {
          await imageUploader.deleteImage(uploadedPublicId);
        } catch (_cleanupErr) {
          // Swallow cleanup errors so the original error is preserved
        }
      }
      return next(err);
    }
  }

  async function listItems(req, res, next) {
    try {
      const result = await listItemsFromDb(prisma, req.query);
      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  }

  async function listMyItems(req, res, next) {
    try {
      const items = await listItemsByUser(prisma, req.user.id);
      return res.status(200).json({ items });
    } catch (err) {
      return next(err);
    }
  }

  async function getItemById(req, res, next) {
    try {
      const item = await findItemById(prisma, req.params.id);
      if (!item) {
        return next(new AppError(404, 'ITEM_NOT_FOUND', 'Item not found'));
      }
      return res.status(200).json({ item });
    } catch (err) {
      return next(err);
    }
  }

  async function deleteItem(req, res, next) {
    try {
      const existing = await findItemById(prisma, req.params.id);
      if (!existing) {
        return next(new AppError(404, 'ITEM_NOT_FOUND', 'Item not found'));
      }

      if (existing.userId !== req.user.id) {
        return next(
          new AppError(403, 'FORBIDDEN', 'You can only delete your own items')
        );
      }

      await deleteItemById(prisma, existing.id);

      if (existing.imagePublicId) {
        try {
          await imageUploader.deleteImage(existing.imagePublicId);
        } catch (cleanupErr) {
          if (env?.NODE_ENV !== 'test') {
            console.error('Failed to delete Cloudinary image:', cleanupErr);
          }
        }
      }

      return res.status(200).json({ ok: true });
    } catch (err) {
      return next(err);
    }
  }

  return {
    createItem,
    listItems,
    listMyItems,
    getItemById,
    deleteItem,
  };
}
