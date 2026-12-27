import { resolveZoneId } from '../config/campusZones.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  createItemWithEmbedding,
  deleteItem as deleteItemById,
  findItemById,
  findItemTimeline,
  findVisualSearchCandidates,
  listItems as listItemsFromDb,
  listItemsByUser,
  updateItemForEdit,
} from '../repositories/item.repository.js';
import { enqueueJob } from '../repositories/job.repository.js';
import { extractColorSignature } from '../services/color.service.js';
import { classifyImageCategories, createMlMutex } from '../services/embedding.service.js';
import { JOB_TYPE_EMBED_AND_MATCH } from '../workers/embed-runner.js';

export function createItemController({
  prisma,
  imageUploader,
  embeddingService,
  matchingService,
  jobWorker,
  syncJobs,
  env,
}) {
  const runSync = syncJobs ?? env?.NODE_ENV === 'test';
  const mlMutex = createMlMutex();

  async function createItem(req, res, next) {
    let uploadedPublicId = null;

    try {
      const {
        type,
        title,
        description,
        category,
        location,
        zoneId,
        occurredAt,
        verificationQuestion,
        lostItemId,
      } = req.body;

      const resolvedZoneId = resolveZoneId(zoneId, location);
      const parsedOccurredAt = occurredAt ?? null;

      let imageUrl = null;
      let imagePublicId = null;

      if (!runSync) {
        if (req.file) {
          const uploaded = await imageUploader.uploadImageBuffer(req.file.buffer);
          imageUrl = uploaded.imageUrl;
          imagePublicId = uploaded.imagePublicId;
          uploadedPublicId = imagePublicId;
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
            zoneId: resolvedZoneId,
            occurredAt: parsedOccurredAt,
            verificationQuestion: verificationQuestion ?? null,
            imageUrl,
            imagePublicId,
            embeddingStatus: 'pending',
          },
          null
        );

        await enqueueJob(prisma, {
          type: JOB_TYPE_EMBED_AND_MATCH,
          payload: {
            itemId: item.id,
            ...(type === 'found' && lostItemId ? { linkedLostItemId: lostItemId } : {}),
          },
        });

        await prisma.itemEvent.create({
          data: {
            itemId: item.id,
            actorId: req.user.id,
            eventType: 'POSTED',
            metadata: { async: true, zoneId: resolvedZoneId },
          },
        });

        if (jobWorker?.kick) {
          Promise.resolve(jobWorker.kick()).catch((err) => {
            if (env?.NODE_ENV !== 'test') {
              console.error('Failed to kick job worker:', err);
            }
          });
        }

        return res.status(201).json({ item });
      }

      const textPrompt = `${title}. ${description}. Category: ${category}`;
      let imageEmbedding = null;
      let textEmbedding = null;
      let colorSignature = null;

      if (req.file) {
        const mimeType = req.file.detectedMimeType || req.file.mimetype;
        const [uploadSettled, embedSettled, colorSettled] =
          await Promise.allSettled([
            imageUploader.uploadImageBuffer(req.file.buffer),
            embeddingService.embedImageBuffer(req.file.buffer, mimeType),
            extractColorSignature(req.file.buffer),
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

        imageEmbedding = embedSettled.value;
        if (colorSettled.status === 'fulfilled' && colorSettled.value.length > 0) {
          colorSignature = colorSettled.value;
        }
      } else {
        textEmbedding = await embeddingService.embedText(textPrompt);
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
          zoneId: resolvedZoneId,
          occurredAt: parsedOccurredAt,
          verificationQuestion: verificationQuestion ?? null,
          imageUrl,
          imagePublicId,
          colorSignature,
          embeddingStatus: 'ready',
        },
        {
          embedding: imageEmbedding || textEmbedding,
          imageEmbedding,
          textEmbedding,
        }
      );

      await prisma.itemEvent
        .create({
          data: {
            itemId: item.id,
            actorId: req.user.id,
            eventType: 'POSTED',
            metadata: { async: false, zoneId: resolvedZoneId },
          },
        })
        .catch(() => {});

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

  function canViewQuarantined(item, user) {
    return Boolean(user && (user.id === item.userId || user.role === 'admin'));
  }

  function runMlExclusive(fn) {
    if (jobWorker?.runExclusive) {
      return jobWorker.runExclusive(fn);
    }
    return mlMutex(fn);
  }

  async function getItemById(req, res, next) {
    try {
      const item = await findItemById(prisma, req.params.id);
      if (!item || (item.quarantined && !canViewQuarantined(item, req.user))) {
        return next(new AppError(404, 'ITEM_NOT_FOUND', 'Item not found'));
      }
      return res.status(200).json({ item });
    } catch (err) {
      return next(err);
    }
  }

  async function updateItem(req, res, next) {
    let newlyUploadedPublicId = null;
    try {
      const existing = await findItemById(prisma, req.params.id);
      if (!existing) {
        return next(new AppError(404, 'ITEM_NOT_FOUND', 'Item not found'));
      }
      if (existing.userId !== req.user.id) {
        return next(
          new AppError(403, 'FORBIDDEN', 'You can only edit your own items')
        );
      }
      if (existing.status !== 'open') {
        return next(
          new AppError(409, 'ITEM_NOT_OPEN', 'Only open items can be edited')
        );
      }

      const patch = {};
      for (const field of [
        'title',
        'description',
        'category',
        'location',
        'verificationQuestion',
        'occurredAt',
      ]) {
        if (req.body[field] !== undefined) {
          patch[field] = req.body[field];
        }
      }

      if (req.body.zoneId !== undefined || req.body.location !== undefined) {
        patch.zoneId = resolveZoneId(
          req.body.zoneId ?? null,
          req.body.location ?? existing.location
        );
      }

      if (req.file) {
        const uploaded = await imageUploader.uploadImageBuffer(req.file.buffer);
        patch.imageUrl = uploaded.imageUrl;
        patch.imagePublicId = uploaded.imagePublicId;
        newlyUploadedPublicId = uploaded.imagePublicId;
      } else if (req.body.removeImage === true) {
        patch.imageUrl = null;
        patch.imagePublicId = null;
        patch.colorSignature = null;
      }

      if (Object.keys(patch).length === 0) {
        return next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            'At least one editable field or image change is required'
          )
        );
      }

      const updated = await updateItemForEdit(prisma, existing.id, patch);

      if (req.body.removeImage === true && !req.file) {
        await prisma.$executeRaw`
          UPDATE "items"
          SET image_embedding = NULL
          WHERE id = ${existing.id}::uuid
        `.catch(() => {});
      }

      if (
        (newlyUploadedPublicId || req.body.removeImage === true) &&
        existing.imagePublicId &&
        existing.imagePublicId !== newlyUploadedPublicId &&
        imageUploader?.deleteImage
      ) {
        await imageUploader.deleteImage(existing.imagePublicId).catch(() => {});
      }

      await enqueueJob(prisma, {
        type: JOB_TYPE_EMBED_AND_MATCH,
        payload: { itemId: updated.id },
      });

      await prisma.itemEvent
        .create({
          data: {
            itemId: updated.id,
            actorId: req.user.id,
            eventType: 'EDITED',
            metadata: { fields: Object.keys(patch) },
          },
        })
        .catch(() => {});

      if (jobWorker?.kick) {
        Promise.resolve(jobWorker.kick()).catch(() => {});
      }

      return res.status(200).json({ item: updated });
    } catch (err) {
      if (newlyUploadedPublicId && imageUploader?.deleteImage) {
        await imageUploader.deleteImage(newlyUploadedPublicId).catch(() => {});
      }
      return next(err);
    }
  }

  async function getTimeline(req, res, next) {
    try {
      const existing = await findItemById(prisma, req.params.id);
      if (!existing || (existing.quarantined && !canViewQuarantined(existing, req.user))) {
        return next(new AppError(404, 'ITEM_NOT_FOUND', 'Item not found'));
      }
      const events = await findItemTimeline(prisma, existing.id);
      return res.status(200).json({ events });
    } catch (err) {
      return next(err);
    }
  }

  async function visualSearch(req, res, next) {
    try {
      if (!req.file) {
        return next(new AppError(400, 'IMAGE_REQUIRED', 'Please upload an image'));
      }
      const mimeType = req.file.detectedMimeType || req.file.mimetype;
      const { imageEmbedding, colorSignature } =
        env?.NODE_ENV === 'production' && jobWorker?.runIsolatedMlTask
          ? await jobWorker.runIsolatedMlTask({
              task: 'VISUAL_SEARCH',
              imageBuffer: req.file.buffer,
              mimeType,
            })
          : await runMlExclusive(async () => {
              const [emb, color] = await Promise.all([
                embeddingService.embedImageBuffer(req.file.buffer, mimeType),
                extractColorSignature(req.file.buffer).catch(() => []),
              ]);
              return { imageEmbedding: emb, colorSignature: color };
            });

      const items = await findVisualSearchCandidates(prisma, {
        imageEmbedding,
        colorSignature,
        limit: 10,
      });

      return res.status(200).json({ items });
    } catch (err) {
      return next(err);
    }
  }

  async function analyzeDraft(req, res, next) {
    try {
      if (!req.file) {
        return next(new AppError(400, 'IMAGE_REQUIRED', 'Please upload an image'));
      }
      const mimeType = req.file.detectedMimeType || req.file.mimetype;
      const result =
        env?.NODE_ENV === 'production' && jobWorker?.runIsolatedMlTask
          ? await jobWorker.runIsolatedMlTask({
              task: 'ANALYZE_DRAFT',
              imageBuffer: req.file.buffer,
              mimeType,
            })
          : await runMlExclusive(async () => {
              const [dominantColors, imageEmbedding] = await Promise.all([
                extractColorSignature(req.file.buffer).catch(() => []),
                embeddingService.embedImageBuffer(req.file.buffer, mimeType),
              ]);
              const classification = await classifyImageCategories(
                imageEmbedding,
                embeddingService
              );
              return {
                ...classification,
                dominantColors,
              };
            });

      return res.status(200).json(result);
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
    updateItem,
    getTimeline,
    visualSearch,
    analyzeDraft,
    deleteItem,
  };
}
