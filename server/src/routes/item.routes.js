import { Router } from 'express';
import { z } from 'zod';
import { createItemController } from '../controllers/item.controller.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { uploadSingleImage, verifyUploadedImageSignature } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';

const ITEM_CATEGORIES = [
  'id_card',
  'electronics',
  'bottle',
  'keys',
  'bag',
  'wallet',
  'books',
  'clothing',
  'other',
];

const createItemBodySchema = z
  .object({
    type: z.enum(['lost', 'found']),
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().min(5).max(1000),
    category: z.enum(ITEM_CATEGORIES),
    location: z.string().trim().min(2).max(160),
    verificationQuestion: z.string().trim().min(5).max(200).optional(),
    lostItemId: z.string().uuid().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'found' && !data.verificationQuestion) {
      ctx.addIssue({
        code: 'custom',
        path: ['verificationQuestion'],
        message: 'verificationQuestion is required for found items',
      });
    }
  });

const listItemsQuerySchema = z.object({
  type: z.enum(['lost', 'found']).optional(),
  category: z.enum(ITEM_CATEGORIES).optional(),
  status: z.enum(['open', 'claimed', 'resolved', 'archived', 'all']).optional(),
  q: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const itemIdParamSchema = z.object({
  id: z.string().uuid(),
});

export function createItemRouter({
  prisma,
  imageUploader,
  embeddingService,
  matchingService,
  env,
}) {
  const router = Router();
  const controller = createItemController({
    prisma,
    imageUploader,
    embeddingService,
    matchingService,
    env,
  });
  const requireAuth = createRequireAuth({ prisma, env });

  router.post(
    '/',
    requireAuth,
    uploadSingleImage,
    verifyUploadedImageSignature,
    validate({ body: createItemBodySchema }),
    controller.createItem
  );
  router.get('/', validate({ query: listItemsQuerySchema }), controller.listItems);
  router.get('/mine', requireAuth, controller.listMyItems);
  router.get('/:id', validate({ params: itemIdParamSchema }), controller.getItemById);
  router.delete(
    '/:id',
    requireAuth,
    validate({ params: itemIdParamSchema }),
    controller.deleteItem
  );

  return router;
}
