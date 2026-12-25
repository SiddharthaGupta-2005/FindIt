# FindIt — Day 2 Implementation Specification (Item Posting, Cloudinary Upload & CLIP Embeddings)

## 1. Mission & Autonomous Execution Rules

Build the **Day 2** backend features for **FindIt** on top of the completed Day 1 codebase (`server/` with Express, Prisma + `pgvector`, and Google Auth). You must execute all steps autonomously, verify every checkpoint, and **do not stop** until:

1. All new dependencies (`multer`, `cloudinary`, `@huggingface/transformers`, `sharp`) are installed and `server/src/config/env.js` validates Cloudinary env vars cleanly.
2. Item endpoints (`POST /api/items`, `GET /api/items`, `GET /api/items/:id`, `DELETE /api/items/:id`) are implemented with Multer memory upload, Cloudinary persistence, and 512-dim CLIP embedding generation stored in Postgres `vector(512)`.
3. All Day 1 and Day 2 automated Supertest + `node --test` tests pass (`npm test` exits `0`), including a raw SQL assertion confirming `vector_dims(embedding) = 512` in `findit_test`.

### Out of Scope for Day 2 (Do NOT implement yet)

* Cosine similarity matching queries, `matches` creation, `claims` submission/approval, or Nodemailer alerts (Day 3).
* React/Vite frontend screens (Day 4).
* Production deployment manifests (Day 5).

---

## 2. Tech Stack & Architectural Decisions

* **Image Upload:** `multer` with `memoryStorage()` (never writes temp files to disk), 5 MB file size limit, strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp`).
* **Cloud Storage:** `cloudinary` (v2 SDK) streaming the in-memory buffer to folder `findit/items` with incoming optimization (`width: 1200, crop: "limit", quality: "auto", fetch_format: "auto"`).
* **Embeddings:** `@huggingface/transformers` using **`Xenova/clip-vit-base-patch32`** (512-dimensional shared image + text vector space):
  * If an image is uploaded: generate a normalized 512-dim **image embedding** from the buffer.
  * If no image is uploaded (e.g., a student posting a `lost` item without a photo): generate a normalized 512-dim **text embedding** from `${title}. ${description}. Category: ${category}`.
  * Both live in the same 512-dim CLIP vector space so Day 3 cosine similarity (`<=>`) matches text-only lost posts against photo-backed found posts seamlessly.
* **Prisma + `pgvector` Writes:** Because `Item.embedding` is `Unsupported("vector(512)")` in Prisma, insert/update the vector via `prisma.$executeRaw` using `'[' + embedding.join(',') + ']'::vector`.
* **Testability (Dependency Injection):** Extend `createApp({ prisma, verifyGoogleToken, imageUploader, embeddingService, env })` so Supertest runs offline and deterministically without calling live Cloudinary or downloading the CLIP model during `npm test`.
* **Privacy Guardrail:** Public item responses (`GET /api/items`, `GET /api/items/:id`) must **never** expose the poster's `email` or `googleSub`—only `{ id, name, avatarUrl }`. Contact details are reserved for approved claims on Day 3.

---

## 3. Files to Add / Update

```text
.
├── postman/
│   └── FindIt-Day2.postman_collection.json
└── server/
    ├── .env.example                          # add CLOUDINARY_* vars
    ├── .env                                  # add CLOUDINARY_* vars
    ├── .env.test                             # add dummy CLOUDINARY_* vars
    ├── package.json                          # add multer, cloudinary, @huggingface/transformers
    ├── src/
    │   ├── app.js                            # wire /api/items + DI for imageUploader & embeddingService
    │   ├── config/
    │   │   └── env.js                        # add CLOUDINARY_* validation
    │   ├── middleware/
    │   │   ├── errorHandler.js               # handle MulterError (400 / 413)
    │   │   └── upload.js                     # Multer memoryStorage + MIME/size validation
    │   ├── services/
    │   │   ├── cloudinary.service.js         # uploadImageBuffer, deleteImage
    │   │   └── embedding.service.js          # CLIP ViT-B/32 image & text 512-dim embeddings
    │   ├── repositories/
    │   │   └── item.repository.js            # createItemWithEmbedding, listItems, findItemById, deleteItem
    │   ├── controllers/
    │   │   └── item.controller.js            # createItem, listItems, getItemById, deleteItem
    │   └── routes/
    │       └── item.routes.js                # /api/items routes
    └── tests/
        └── items.test.js                     # full Day 2 integration test suite
```

---

## 4. Phase-by-Phase Implementation Plan

### Phase 1: Dependencies & Environment Configuration

1. In `server/`, install dependencies:

   ```bash
   npm install multer cloudinary @huggingface/transformers
   ```
2. Update `server/.env.example`, `server/.env`, and `server/.env.test` to include:

   ```env
   CLOUDINARY_CLOUD_NAME=your_cloud_name
   CLOUDINARY_API_KEY=your_api_key
   CLOUDINARY_API_SECRET=your_api_secret
   ```
3. Update `server/src/config/env.js`:
   * Add `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` as strings (required when `NODE_ENV !== 'test'`, optional/defaultable to `'test'` when `NODE_ENV === 'test'`).

---

### Phase 2: Multer Upload Middleware & Error Handling

1. Create `server/src/middleware/upload.js`:
   * Configure `multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter })`.
   * `fileFilter` allows only `['image/jpeg', 'image/png', 'image/webp']`. Reject other MIME types by passing `new AppError(400, 'INVALID_FILE_TYPE', 'Only JPEG, PNG, and WebP images are allowed')`.
   * Export `uploadSingleImage = upload.single('image')`.
2. Update `server/src/middleware/errorHandler.js`:
   * Handle `multer.MulterError`:
     * `LIMIT_FILE_SIZE` -> `413 { error: 'Image must be 5 MB or smaller', code: 'FILE_TOO_LARGE' }`.
     * Other Multer errors -> `400 { error: err.message, code: 'UPLOAD_ERROR' }`.

---

### Phase 3: Cloudinary & CLIP Embedding Services

1. Create `server/src/services/cloudinary.service.js`:
   * Exports `createCloudinaryService(env)` returning `{ uploadImageBuffer, deleteImage }`:
     * Configures `cloudinary.config({ cloud_name, api_key, api_secret })`.
     * `uploadImageBuffer(buffer, { folder = 'findit/items' } = {})`: wraps `cloudinary.uploader.upload_stream({ folder, resource_type: 'image', transformation: [{ width: 1200, crop: 'limit', quality: 'auto', fetch_format: 'auto' }] })` in a Promise, piping `buffer`, and resolves `{ imageUrl: result.secure_url, imagePublicId: result.public_id }`.
     * `deleteImage(publicId)`: if `publicId` is truthy, calls `cloudinary.uploader.destroy(publicId, { resource_type: 'image' })`.
2. Create `server/src/services/embedding.service.js`:
   * Exports `createEmbeddingService()` returning `{ embedImageBuffer, embedText }`:
     * Lazy-loads `AutoProcessor`, `AutoTokenizer`, `CLIPVisionModelWithProjection`, and `CLIPTextModelWithProjection` from `@huggingface/transformers` for model `'Xenova/clip-vit-base-patch32'` (cached in a singleton promise so the model loads once per process).
     * `embedImageBuffer(buffer)`: converts `buffer` into a `RawImage` (via `RawImage.fromBlob(new Blob([buffer]))`), runs processor + vision model, extracts `image_embeds.data` (Float32Array of length 512), L2-normalizes it, and returns `Array.from(normalized)` (512 numbers).
     * `embedText(text)`: tokenizes `text`, runs text model, extracts `text_embeds.data` (length 512), L2-normalizes it, and returns `Array.from(normalized)` (512 numbers).
     * Helper `l2Normalize(vec)` ensures unit length so cosine distance (`<=>`) is accurate and consistent.

---

### Phase 4: Item Repository, Controller & Routes

1. Create `server/src/repositories/item.repository.js`:

   * Define `SAFE_USER_SELECT = { id: true, name: true, avatarUrl: true }` (never expose `email` or `googleSub`).
   * `createItemWithEmbedding(prisma, itemData, embedding)`:
     * Runs inside `prisma.$transaction(async (tx) => { ... })`:
       1. Creates the item with `tx.item.create({ data: itemData, include: { user: { select: SAFE_USER_SELECT } } })`.
       2. If `Array.isArray(embedding) && embedding.length === 512`, formats `const vectorLiteral = \`\[\${embedding.join(',')}\]\`\` and executes:

          ```js
          await tx.$executeRaw`
            UPDATE "items"
            SET "embedding" = ${vectorLiteral}::vector
            WHERE "id" = ${created.id}::uuid
          `;
          ```
       3. Returns `created`.
   * `listItems(prisma, { type, category, status, q, page = 1, limit = 20 })`:
     * Builds Prisma `where` clause: optional `type`, `category` (case-insensitive equals), `status` (defaults to `'open'` unless `'all'` is passed), and `q` (case-insensitive `contains` on `title`, `description`, or `location`).
     * Returns `{ items, pagination: { page, limit, total, totalPages } }` ordered by `createdAt: 'desc'`, with `user: { select: SAFE_USER_SELECT }`.
   * `findItemById(prisma, id)`:
     * `prisma.item.findUnique({ where: { id }, include: { user: { select: SAFE_USER_SELECT } } })`.
   * `deleteItem(prisma, id)`:
     * `prisma.item.delete({ where: { id } })`.

2. Create `server/src/controllers/item.controller.js` & `server/src/routes/item.routes.js`:

   * **Validation Schemas (Zod):**
     * `createItemBodySchema`:
       * `type`: `z.enum(['lost', 'found'])`
       * `title`: `z.string().trim().min(3).max(120)`
       * `description`: `z.string().trim().min(5).max(1000)`
       * `category`: `z.enum(['id_card', 'electronics', 'bottle', 'keys', 'bag', 'wallet', 'books', 'clothing', 'other'])`
       * `location`: `z.string().trim().min(2).max(160)`
       * `verificationQuestion`: `z.string().trim().min(5).max(200).optional()`
       * `.superRefine(...)`: if `type === 'found'` and `!verificationQuestion`, add a Zod issue requiring `verificationQuestion` for found items.
     * `listItemsQuerySchema`: `type` (optional enum), `category` (optional enum), `status` (optional enum `'open' | 'claimed' | 'resolved' | 'archived' | 'all'`), `q` (optional trimmed string), `page` (coerced int min 1, default 1), `limit` (coerced int min 1 max 50, default 20).
     * `itemIdParamSchema`: `id: z.string().uuid()`.
   * **`POST /api/items`** (`requireAuth`, `uploadSingleImage`, `validate({ body: createItemBodySchema })`):
     1. If `req.file` is present: run `imageUploader.uploadImageBuffer(req.file.buffer)` and `embeddingService.embedImageBuffer(req.file.buffer)` in parallel via `Promise.all`.
     2. If `req.file` is absent: run `embeddingService.embedText(\`\${title}. \${description}. Category: \${category}\`)\`.
     3. Call `createItemWithEmbedding(prisma, { userId: req.user.id, type, title, description, category, location, verificationQuestion, imageUrl, imagePublicId }, embedding)`.
     4. **Cleanup on failure:** If DB persistence fails after an image was uploaded to Cloudinary, call `imageUploader.deleteImage(imagePublicId)` in the `catch` block (swallowing cleanup errors) before rethrowing.
     5. Return `201 { item }`.
   * **`GET /api/items`** (`validate({ query: listItemsQuerySchema })`):
     * Returns `200 { items, pagination }`.
   * **`GET /api/items/:id`** (`validate({ params: itemIdParamSchema })`):
     * Returns `200 { item }` or `404 { error: 'Item not found', code: 'ITEM_NOT_FOUND' }`.
   * **`DELETE /api/items/:id`** (`requireAuth`, `validate({ params: itemIdParamSchema })`):
     * Fetches item; if missing -> `404`.
     * If `item.userId !== req.user.id` -> `403 { error: 'You can only delete your own items', code: 'FORBIDDEN' }`.
     * Deletes DB row, then calls `imageUploader.deleteImage(item.imagePublicId)` if `imagePublicId` exists.
     * Returns `200 { ok: true }`.

3. Update `server/src/app.js`:

   * Accept optional `imageUploader` and `embeddingService` in `createApp({ prisma, verifyGoogleToken, imageUploader, embeddingService, env })` (defaulting to `createCloudinaryService(env)` and `createEmbeddingService()`).
   * Mount `/api/items`.

---

### Phase 5: Automated Integration Tests & Postman Collection

1. Create `server/tests/items.test.js` (against `findit_test` with mocked `imageUploader` and `embeddingService` returning a deterministic 512-dim normalized vector):
   * `POST /api/items` without auth cookie returns `401`.
   * `POST /api/items` (`type: 'found'`) with a valid PNG buffer uploads image, returns `201 { item }` with `imageUrl` & `imagePublicId`, and persists a 512-dim vector in Postgres (verified via `SELECT vector_dims(embedding) AS dims FROM items WHERE id = $1::uuid` -> `dims === 512`).
   * `POST /api/items` (`type: 'lost'`) without an image calls `embedText`, returns `201 { item }` with `imageUrl: null`, and persists a 512-dim vector.
   * `POST /api/items` (`type: 'found'`) missing `verificationQuestion` returns `400`.
   * `POST /api/items` with a non-image MIME type (e.g., `text/plain`) returns `400`.
   * `POST /api/items` with a file > 5 MB returns `413`.
   * `GET /api/items` supports filtering by `type`, `category`, `q`, and pagination, and confirms `user.email` is **not** present in the response.
   * `GET /api/items/:id` returns `200` for valid ID, `400` for invalid UUID, and `404` for nonexistent UUID.
   * `DELETE /api/items/:id` returns `403` when attempted by a different authenticated user, and `200 { ok: true }` when attempted by the owner—verifying both DB deletion and `imageUploader.deleteImage(publicId)` invocation.
2. Create `postman/FindIt-Day2.postman_collection.json` covering `POST /api/items` (multipart form-data), `GET /api/items` (with query filters), `GET /api/items/:id`, and `DELETE /api/items/:id`.

---

## 5. Final Verification Checklist (Must All Pass Before Finishing)

Run these commands from `server/` and confirm all succeed:

1. `npm test` -> **All** Day 1 (`health.test.js`, `auth.test.js`) and Day 2 (`items.test.js`) tests pass with exit code `0`.
2. Confirm no temporary image files are created on disk during test runs.