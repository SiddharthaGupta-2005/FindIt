# FindIt — Day 3 Implementation Specification (AI Matching, Claims & Email Notifications)

## 1. Mission & Autonomous Execution Rules

Build the **Day 3** backend features for **FindIt** on top of the completed Day 1 (Express, Prisma + `pgvector`, Google Auth) and Day 2 (Item Posting, Multer + Cloudinary, CLIP `vector(512)` embeddings) codebase. You must execute all steps autonomously, verify every checkpoint, and **do not stop** until:

1. `nodemailer` is installed and `server/src/config/env.js` validates matching & optional SMTP env vars cleanly.
2. The Day 3 Prisma migration (partial unique index for active claims + match lookup indexes) applies idempotently to both `findit_dev` and `findit_test`.
3. Posting an item automatically triggers `pgvector` cosine similarity matching (`lost` ↔ `found`), persists `matches` rows, and dispatches non-blocking match emails without leaking contact details.
4. Full claim lifecycle endpoints (`POST /api/items/:id/claims`, `GET /api/items/:id/claims`, `GET /api/claims/mine`, `PATCH /api/claims/:id`, `PATCH /api/items/:id/resolve`) enforce the verification-question privacy gate, atomic `FOR UPDATE` approval, and mutual email unlock.
5. **All** Day 1, Day 2, and Day 3 Supertest + `node --test` integration tests pass (`npm test` exits `0`).

### Out of Scope for Day 3 (Do NOT implement yet)

* BullMQ / Redis background job queues (keep a clean service boundary so it can be swapped in post-MVP).
* WebSockets / SSE real-time notifications.
* React/Vite frontend screens (Day 4).
* Production deployment manifests and final security audit (Day 5).

---

## 2. Tech Stack & Architectural Decisions

* **Vector Matching (`pgvector`):** Parameterized `prisma.$queryRaw` calculating `1 - (i.embedding <=> target.embedding) AS similarity_score` against opposite-type (`lost` ↔ `found`), `open` items owned by other users.
* **Configurable Sensitivity:** `MATCH_SIMILARITY_THRESHOLD` (default `0.72`) and `MATCH_MAX_RESULTS` (default `5`) in `env.js`.
* **Claim Target Rule:** Claims are only permitted on `open` `found` items (where the finder defined `verificationQuestion`). Self-claiming is forbidden.
* **Strict Contact Privacy Boundary:**
  * Public item feeds, item details, match lists, and `pending`/`rejected` claims **never** serialize `user.email` or `googleSub`—only `SAFE_USER_SELECT = { id: true, name: true, avatarUrl: true }`.
  * `CONTACT_USER_SELECT = { id: true, name: true, avatarUrl: true, email: true }` is exposed **only** when `claim.status === 'approved'`, and **only** to the finder and the approved claimant.
* **Concurrency Safety:** Claim approval runs inside `prisma.$transaction` with a row-level lock (`SELECT id, status FROM "items" WHERE id = $1::uuid FOR UPDATE`) so two concurrent approvals on the same item can never both succeed.
* **Email Delivery & Testability:** `nodemailer` wrapped in `createEmailService(env)` and injected via `createApp({ emailService })`. When `SMTP_HOST` is blank in local dev, fall back to `nodemailer.createTransport({ jsonTransport: true })` so local development works with zero external credentials.
* **Non-Fatal Side Effects:** Matching and email errors are caught and logged so an SMTP failure never breaks `POST /api/items` or `PATCH /api/claims/:id`.

---

## 3. Files to Add / Update

```text
.
├── postman/
│   └── FindIt-Day3.postman_collection.json
└── server/
    ├── .env.example                          # add MATCH_* and SMTP_* vars
    ├── .env                                  # add MATCH_* and SMTP_* vars
    ├── .env.test                             # add MATCH_* vars
    ├── package.json                          # add nodemailer
    ├── prisma/
    │   └── migrations/
    │       └── <timestamp>_day3_constraints/
    │           └── migration.sql             # partial unique index + match indexes
    ├── src/
    │   ├── app.js                            # wire /api/matches, /api/claims, DI for emailService
    │   ├── config/
    │   │   └── env.js                        # add MATCH_* and optional SMTP_* validation
    │   ├── middleware/
    │   │   └── rateLimit.js                  # add createClaimRateLimiter
    │   ├── services/
    │   │   ├── email.service.js              # Nodemailer templates + HTML escaping + dev fallback
    │   │   ├── matching.service.js           # runMatchingForItem + match notifications
    │   │   └── claim.service.js              # transactional claim lifecycle + privacy gate
    │   ├── repositories/
    │   │   ├── match.repository.js           # pgvector cosine query + match CRUD
    │   │   └── claim.repository.js           # claim CRUD + locked approval helpers
    │   ├── controllers/
    │   │   ├── item.controller.js            # hook runMatchingForItem after item creation
    │   │   ├── match.controller.js           # listMyMatches, listItemMatches, dismissMatch
    │   │   └── claim.controller.js           # createClaim, listItemClaims, listMyClaims, reviewClaim, resolveItem
    │   └── routes/
    │       ├── match.routes.js               # /api/matches routes
    │       └── claim.routes.js               # /api/claims + /api/items/:id/claims + resolve routes
    └── tests/
        ├── matching.test.js                  # vector matching + privacy + email tests
        └── claims.test.js                    # claim lifecycle + race/auth/privacy tests
```

---

## 4. Phase-by-Phase Implementation Plan

### Phase 1: Dependencies, Env Validation & Prisma Migration

1. In `server/`, install Nodemailer:

   ```bash
   npm install nodemailer
   ```
2. Update `server/.env.example`, `server/.env`, and `server/.env.test` to include:

   ```env
   MATCH_SIMILARITY_THRESHOLD=0.72
   MATCH_MAX_RESULTS=5
   CLIENT_URL=http://localhost:5173
   SMTP_HOST=
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=
   SMTP_PASS=
   EMAIL_FROM=FindIt Campus <noreply@findit.local>
   ```
3. Update `server/src/config/env.js`:
   * `MATCH_SIMILARITY_THRESHOLD`: coerced number between `0` and `1` (default `0.72`).
   * `MATCH_MAX_RESULTS`: coerced integer between `1` and `20` (default `5`).
   * `CLIENT_URL`: URL string (default `http://localhost:5173`).
   * Optional SMTP fields: `SMTP_HOST` (optional string), `SMTP_PORT` (coerced int, default `587`), `SMTP_SECURE` (string `'true'` -> boolean, default `false`), `SMTP_USER` (optional string), `SMTP_PASS` (optional string), `EMAIL_FROM` (string, default `'FindIt Campus <noreply@findit.local>'`).
4. Create a new Prisma migration (`npx prisma migrate dev --create-only --name day3_constraints`) and add:

   ```sql
   CREATE UNIQUE INDEX IF NOT EXISTS idx_claims_one_active_per_user_item
     ON "claims" ("item_id", "claimant_id")
     WHERE "status" IN ('pending', 'approved');
   
   CREATE INDEX IF NOT EXISTS idx_matches_lost_item_id ON "matches" ("lost_item_id");
   CREATE INDEX IF NOT EXISTS idx_matches_found_item_id ON "matches" ("found_item_id");
   ```

   Apply migrations to both `findit_dev` (`npm run db:migrate`) and `findit_test` (`npm run db:migrate:test`).

---

### Phase 2: Nodemailer Notification Service

1. Create `server/src/services/email.service.js`:
   * Helper `escapeHtml(str)` escaping `&`, `<`, `>`, `"`, `'`.
   * `createEmailService(env)`:
     * If `env.SMTP_HOST` is non-empty, configure `nodemailer.createTransport({ host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE, auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined })`.
     * Otherwise, use `nodemailer.createTransport({ jsonTransport: true })`.
   * Export four async methods (each catches/logs transport errors so callers never crash):
     * `sendMatchNotification({ toEmail, recipientName, ownItem, matchedItem, similarityScore })`:
       * Subject: `Possible match found for "${ownItem.title}" on FindIt`
       * Body: includes `matchedItem.title`, `matchedItem.location`, percentage score (`Math.round(similarityScore * 100)%`), and link `${env.CLIENT_URL}/items/${matchedItem.id}`. **Must NOT include the other user's email.**
     * `sendNewClaimNotification({ toEmail, finderName, itemTitle, claimantName, answer, itemId })`:
       * Subject: `New claim submitted for "${itemTitle}"`
       * Body: shows `claimantName`, their verification `answer`, and link `${env.CLIENT_URL}/items/${itemId}` to review. **Must NOT include claimant's email.**
     * `sendClaimApprovedNotification({ finder, claimant, item })`:
       * Sends two emails:
         1. To `claimant.email`: confirms claim approved for `item.title` and shares `finder.name` + `finder.email`.
         2. To `finder.email`: confirms you approved `claimant.name`'s claim for `item.title` and shares `claimant.email`.
     * `sendClaimRejectedNotification({ toEmail, claimantName, itemTitle })`:
       * Subject: `Update on your claim for "${itemTitle}"`
       * Body: polite notice that the verification answer was not approved.

---

### Phase 3: `pgvector` Matching Engine & Routes

1. Create `server/src/repositories/match.repository.js`:

   * `SAFE_USER_SELECT = { id: true, name: true, avatarUrl: true }`.
   * `findCandidateMatches(prisma, { itemId, threshold, limit })`:
     * First check if the source item exists and has a non-null embedding (`SELECT id, type, user_id, (embedding IS NOT NULL) AS has_embedding FROM "items" WHERE id = $1::uuid`). If missing or `!has_embedding`, return `[]`.
     * Run parameterized `prisma.$queryRaw`:

       ```sql
       SELECT
         candidate.id AS candidate_id,
         (1 - (candidate.embedding <=> source.embedding))::float8 AS similarity_score
       FROM "items" source
       JOIN "items" candidate
         ON candidate.type <> source.type
        AND candidate.status = 'open'
        AND candidate.user_id <> source.user_id
        AND candidate.embedding IS NOT NULL
       WHERE source.id = ${itemId}::uuid
         AND (1 - (candidate.embedding <=> source.embedding)) >= ${threshold}
       ORDER BY candidate.embedding <=> source.embedding ASC
       LIMIT ${limit}
       ```
   * `upsertMatches(prisma, pairs)`:
     * Each pair is `{ lostItemId, foundItemId, similarityScore }`.
     * Upserts on unique `(lostItemId, foundItemId)` (updating `similarityScore` if higher, never resetting `notifiedAt`), and returns full match records including `lostItem` and `foundItem` (with owner `id, name, email` for internal notification dispatch only).
   * `markMatchesNotified(prisma, matchIds)`: sets `notifiedAt = new Date()` where `id IN matchIds`.
   * `listMatchesForUser(prisma, userId)`: returns non-dismissed matches where `lostItem.userId === userId || foundItem.userId === userId`, ordered by `similarityScore: 'desc'`, selecting only `SAFE_USER_SELECT` for both item owners.
   * `listMatchesForItem(prisma, itemId)`: returns non-dismissed matches for `itemId`, ordered by `similarityScore: 'desc'`, selecting only `SAFE_USER_SELECT`.
   * `findMatchById(prisma, matchId)` and `updateMatchStatus(prisma, matchId, status)`.

2. Create `server/src/services/matching.service.js`:

   * `createMatchingService({ prisma, emailService, env })` returning `{ runMatchingForItem }`:
     * Calls `findCandidateMatches` with `env.MATCH_SIMILARITY_THRESHOLD` and `env.MATCH_MAX_RESULTS`.
     * Maps candidates into `{ lostItemId, foundItemId, similarityScore }` based on source item's `type`.
     * Calls `upsertMatches`.
     * Filters to matches where `notifiedAt === null`; for each, sends `sendMatchNotification` to both the lost-item owner and found-item owner, then calls `markMatchesNotified`.
     * Wraps execution in `try/catch` so matching errors are logged without breaking item creation.

3. Hook into `server/src/controllers/item.controller.js`:

   * In `POST /api/items`, right after `createItemWithEmbedding` succeeds, await `matchingService.runMatchingForItem(created.id)` (non-fatal) before returning `201 { item }`.

4. Create `server/src/controllers/match.controller.js` & `server/src/routes/match.routes.js`:

   * `GET /api/matches` (`requireAuth`): returns `200 { matches }`.
   * `GET /api/items/:id/matches` (`requireAuth`, UUID param): verifies item exists (`404`) and `item.userId === req.user.id` (`403`), returns `200 { matches }`.
   * `PATCH /api/matches/:id` (`requireAuth`, UUID param, Zod `{ status: z.enum(['dismissed']) }`): verifies match exists (`404`) and caller owns either `lostItem` or `foundItem` (`403`), updates status, returns `200 { match }`.

---

### Phase 4: Claims Workflow, Verification Gate & Rate Limiting

1. Update `server/src/middleware/rateLimit.js`:
   * Export `createClaimRateLimiter(env)`: `10` requests per `15` minutes per IP (`skip: () => env.NODE_ENV === 'test'`).
2. Create `server/src/repositories/claim.repository.js` and `server/src/services/claim.service.js`:
   * Define `SAFE_USER_SELECT = { id: true, name: true, avatarUrl: true }` and `CONTACT_USER_SELECT = { id: true, name: true, avatarUrl: true, email: true }`.
   * `createClaim({ itemId, claimantId, answer })`:
     * Fetch item (with finder `id, name, email`). If missing -> `404`.
     * If `item.type !== 'found'` -> `400` (`CLAIMS_FOUND_ONLY`, `'Claims can only be submitted on found items'`).
     * If `item.status !== 'open'` -> `409` (`ITEM_NOT_OPEN`, `'This item is no longer open for claims'`).
     * If `item.userId === claimantId` -> `400` (`SELF_CLAIM_FORBIDDEN`, `'You cannot claim your own item'`).
     * Check existing active (`pending` or `approved`) claim for `(itemId, claimantId)`; if found -> `409` (`DUPLICATE_CLAIM`).
     * Create `pending` claim, send `emailService.sendNewClaimNotification` (non-fatal), and return sanitized claim (no emails).
   * `listClaimsForItem({ itemId, requesterId })`:
     * Fetch item; if missing -> `404`. If `item.userId !== requesterId` -> `403`.
     * Fetch claims ordered by `createdAt: 'desc'`. For each claim, include `claimant.email` **only if** `claim.status === 'approved'`; otherwise strip `email`.
   * `listMyClaims(claimantId)`:
     * Fetch claims where `claimantId`, ordered by `createdAt: 'desc'`, including `item` and `item.user`.
     * Include `item.user.email` **only if** `claim.status === 'approved'`; otherwise strip `email`.
   * `reviewClaim({ claimId, reviewerId, status })`:
     * Runs inside `prisma.$transaction(async (tx) => { ... })`:
       1. Load claim with `item` (including `item.user`) and `claimant`. If missing -> `404`.
       2. If `claim.item.userId !== reviewerId` -> `403`.
       3. Lock item row: `await tx.$queryRaw\`SELECT id, status FROM "items" WHERE id = \${claim.itemId}::uuid FOR UPDATE\`\`.
       4. Re-check claim `status === 'pending'` and locked item `status === 'open'`; if not -> `409` (`CLAIM_CONFLICT`).
       5. If `status === 'rejected'`: update claim to `rejected` + `reviewedAt: new Date()`.
       6. If `status === 'approved'`:
          * Update this claim to `approved` + `reviewedAt: new Date()`.
          * Fetch other `pending` claims on `claim.itemId` (to notify them after commit) and `updateMany` them to `rejected` + `reviewedAt: new Date()`.
          * Update item `status` to `'claimed'`.
          * Update `matches` where `foundItemId = claim.itemId` and `status = 'suggested'` to `'confirmed'`.
     * After transaction commits:
       * If approved: dispatch `sendClaimApprovedNotification` + `sendClaimRejectedNotification` for any displaced claimants.
       * If rejected: dispatch `sendClaimRejectedNotification`.
     * Return updated claim (with `claimant.email` included only if `approved`).
   * `resolveItem({ itemId, ownerId })`:
     * Fetch item; if missing -> `404`. If `item.userId !== ownerId` -> `403`.
     * If `item.status !== 'claimed'` -> `409` (`ITEM_NOT_CLAIMED`, `'Only claimed items can be marked resolved'`).
     * Update item `status` to `'resolved'` and return updated item.
3. Create `server/src/controllers/claim.controller.js` & `server/src/routes/claim.routes.js`:
   * `POST /api/items/:id/claims` (`requireAuth`, `claimRateLimiter`, UUID param, Zod `{ answer: z.string().trim().min(2).max(500) }`) -> `201 { claim }`
   * `GET /api/items/:id/claims` (`requireAuth`, UUID param) -> `200 { claims }`
   * `GET /api/claims/mine` (`requireAuth`) -> `200 { claims }`
   * `PATCH /api/claims/:id` (`requireAuth`, UUID param, Zod `{ status: z.enum(['approved', 'rejected']) }`) -> `200 { claim }`
   * `PATCH /api/items/:id/resolve` (`requireAuth`, UUID param) -> `200 { item }`
4. Update `server/src/app.js` to accept optional `emailService` in `createApp(...)` (defaulting to `createEmailService(env)`), wire `matchingService`, and mount match + claim routes.

---

### Phase 5: Automated Integration Tests & Postman Collection

1. Create `server/tests/matching.test.js` (using deterministic 512-dim unit vectors via injected `embeddingService` and a spy `emailService`):
   * Posting a `lost` item and a `found` item by two different users with identical/near-identical unit vectors automatically creates a `matches` row with `similarityScore >= 0.99`, and sends match emails to both users **without** exposing the other user's email.
   * Posting an item with an orthogonal vector (`similarityScore < 0.72`) does **not** create a match.
   * Same-type items (`found` + `found`) or same-owner items (`lost` + `found` by User A) do **not** match.
   * `GET /api/matches` and `GET /api/items/:id/matches` return matches without `email` fields; non-owners get `403` on `GET /api/items/:id/matches`.
   * `PATCH /api/matches/:id` with `{ status: 'dismissed' }` hides the match from `GET /api/matches`; non-participants get `403`.
2. Create `server/tests/claims.test.js`:
   * `POST /api/items/:id/claims` creates a `pending` claim on an `open` `found` item and triggers `sendNewClaimNotification`.
   * Rejects claims on `lost` items (`400`), self-claims (`400`), and duplicate active claims (`409`).
   * Privacy gate: `GET /api/items/:id/claims` and `GET /api/claims/mine` do **not** contain `email` while claim is `pending` or `rejected`.
   * Non-finder gets `403` on `GET /api/items/:id/claims` and `PATCH /api/claims/:id`.
   * Atomic approval: with two pending claims (Claim A and Claim B) on the same `found` item, approving Claim A marks Claim A `approved`, auto-rejects Claim B, sets item `status = 'claimed'`, blocks new claims (`409`), unlocks mutual `email` in `GET /api/claims/mine` and `GET /api/items/:id/claims`, and triggers `sendClaimApprovedNotification` + `sendClaimRejectedNotification` for Claim B.
   * `PATCH /api/items/:id/resolve` transitions `claimed` -> `resolved` for the owner (`200`) and rejects non-owners (`403`).
3. Create `postman/FindIt-Day3.postman_collection.json` covering all match, claim, and resolve endpoints.

---

## 5. Final Verification Checklist (Must All Pass Before Finishing)

Run these commands from `server/` and confirm all succeed:

1. `npm run db:migrate && npm run db:migrate` -> idempotent on `findit_dev`.
2. `npm run db:migrate:test` -> succeeds cleanly on `findit_test`.
3. `npm test` -> **All** Day 1 (`health.test.js`, `auth.test.js`), Day 2 (`items.test.js`), and Day 3 (`matching.test.js`, `claims.test.js`) tests pass with exit code `0`.