# FindIt — Day 5 Implementation Specification (Security Hardening, Audit & Deployment)

## 1. Mission & Autonomous Execution Rules

Harden **FindIt** (Days 1–4) for production, add an automated security regression test suite, and generate all deployment manifests and documentation so the app can be deployed cleanly to **Neon/Supabase (`pgvector`) + Render/Railway + Vercel/Render Static**.

You must execute all steps autonomously, verify every checkpoint, and **do not stop** until:

1. Express production hardening (`trust proxy`, strict CORS allowlist, cross-origin cookie safety, magic-byte image validation, global + endpoint rate limiting, and Helmet headers) is implemented.
2. `server/tests/security.test.js` is added and **all** backend tests (`cd server && npm test`) pass 100%.
3. `cd client && npm test` and `cd client && npm run build` pass 100%.
4. Deployment manifests (`render.yaml`, `client/vercel.json`, `server/Dockerfile`), `server/scripts/smoke-test.js`, `DEPLOYMENT.md`, and root `README.md` are created and verified.
5. `git status` / `.gitignore` checks confirm no `.env` files or secrets are staged or exposed.

---

## 2. Files to Add / Update

```text
.
├── README.md                                 # project overview, local setup, architecture
├── DEPLOYMENT.md                             # step-by-step Neon + Render + Vercel + Google OAuth guide
├── render.yaml                               # Render Blueprint (backend web service + frontend static site)
├── client/
│   └── vercel.json                           # SPA rewrite rule for Vercel deployment
└── server/
    ├── Dockerfile                            # production container for Render/Railway
    ├── .dockerignore
    ├── package.json                          # add "smoke": "node scripts/smoke-test.js"
    ├── scripts/
    │   └── smoke-test.js                     # live post-deploy health, CORS & header verifier
    ├── src/
    │   ├── app.js                            # trust proxy, strict CORS, global rate limiter
    │   ├── config/
    │   │   └── env.js                        # support comma-separated CLIENT_ORIGINS + TRUST_PROXY
    │   └── middleware/
    │       ├── rateLimit.js                  # add createGlobalRateLimiter
    │       └── upload.js                     # add magic-byte signature validation (JPEG/PNG/WebP)
    └── tests/
        └── security.test.js                  # security regression suite (IDOR, leaks, spoofed uploads, CORS)
```

---

## 3. Phase-by-Phase Implementation Plan

### Phase 1: Express Production Hardening & Upload Magic-Byte Validation

1. **Update `server/src/config/env.js` & `server/.env.example`:**
   * Support `TRUST_PROXY` (optional boolean/number, default `1` in `production`, `0` otherwise).
   * Ensure `CLIENT_ORIGIN` supports either a single URL or comma-separated allowed origins (parsed into an array of trimmed origin strings) so staging/production URLs work cleanly without wildcard `*`.
   * Enforce that when `NODE_ENV === 'production'` and `COOKIE_SAME_SITE === 'none'`, cookies always set `secure: true`.
2. **Update `server/src/middleware/upload.js`:**
   * Add a `validateImageMagicBytes(buffer)` helper (no extra heavy dependencies needed):
     * **JPEG:** starts with `FF D8 FF`
     * **PNG:** starts with `89 50 4E 47 0D 0A 1A 0A`
     * **WebP:** starts with `52 49 46 46` (`RIFF`) at bytes 0–3 AND `57 45 42 50` (`WEBP`) at bytes 8–11
   * Export a middleware `verifyUploadedImageSignature` that runs right after `uploadSingleImage`: if `req.file` is present and `!validateImageMagicBytes(req.file.buffer)`, call `next(new AppError(400, 'INVALID_IMAGE_SIGNATURE', 'Uploaded file content does not match a valid JPEG, PNG, or WebP image'))`.
   * Wire `verifyUploadedImageSignature` into `POST /api/items` in `server/src/routes/item.routes.js`.
3. **Update `server/src/middleware/rateLimit.js`:**
   * Export `createGlobalRateLimiter(env)`: `120` requests per `15` minutes per IP (`standardHeaders: true`, `legacyHeaders: false`, `skip: () => env.NODE_ENV === 'test'`).
4. **Update `server/src/app.js`:**
   * Configure `if (env.TRUST_PROXY) app.set('trust proxy', env.TRUST_PROXY);` so `express-rate-limit` and `req.secure` work accurately behind Render/Railway reverse proxies.
   * Configure strict `cors`:
     * Allow requests with no `Origin` header (curl, server-to-server, Supertest) or whose `Origin` is in the parsed `CLIENT_ORIGIN` allowlist.
     * Reject disallowed origins cleanly (no `Access-Control-Allow-Origin` header).
   * Apply `createGlobalRateLimiter(env)` to `/api`.
   * Keep `helmet()` enabled with `crossOriginResourcePolicy: { policy: 'cross-origin' }` if needed for assets, ensuring `X-Powered-By` is stripped and `X-Content-Type-Options: nosniff` is present.

---

### Phase 2: Security Regression Test Suite

Create `server/tests/security.test.js` (running against `findit_test` with `node:test` + `supertest`):

1. **Security Headers & CORS:**
   * `GET /api/health` strips `X-Powered-By` and includes `X-Content-Type-Options: nosniff`.
   * Requests from a disallowed `Origin: https://evil.example.com` do **not** receive `Access-Control-Allow-Origin`.
   * Requests from the configured `CLIENT_ORIGIN` receive `Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials: true`.
2. **Spoofed Image Upload Rejection:**
   * `POST /api/items` with a fake `Content-Type: image/png` header whose buffer is plain text (`Buffer.from('not a real png')`) returns `400` (`INVALID_IMAGE_SIGNATURE`) and never calls `imageUploader.uploadImageBuffer`.
   * `POST /api/items` with a valid PNG magic-byte header (`89 50 4E 47 0D 0A 1A 0A ...`) succeeds (`201`).
3. **IDOR & Authorization Boundaries:**
   * User B cannot `DELETE /api/items/:id` owned by User A (`403`).
   * User B cannot `PATCH /api/items/:id/resolve` owned by User A (`403`).
   * User B cannot `GET /api/items/:id/claims` or `GET /api/items/:id/matches` for User A's item (`403`).
   * User C (unrelated third party) cannot `PATCH /api/matches/:id` between User A and User B (`403`).
4. **Contact Email Leak Audit:**
   * Verify `JSON.stringify(response.body)` does **not** contain User A's or User B's email address in:
     * `GET /api/items`
     * `GET /api/items/:id`
     * `GET /api/matches`
     * `GET /api/items/:id/claims` (while `pending`)
     * `GET /api/claims/mine` (while `pending` or `rejected`)

---

### Phase 3: Deployment Manifests & Live Smoke-Test Script

1. **Create `server/.dockerignore`:** ignore `node_modules`, `.env`, `.env.test`, `tests`, `coverage`, `*.log`.
2. **Create `server/Dockerfile`:**
   * Base: `node:20-slim` (installs `openssl` for Prisma engine compatibility).
   * Copies `package*.json` and `prisma/`, runs `npm ci --omit=dev` and `npx prisma generate`.
   * Copies `src/`, sets `NODE_ENV=production`, exposes `4000`, and runs `sh -c "npx prisma migrate deploy && node src/server.js"`.
3. **Create root `render.yaml`:**
   * Defines two services:
     * `findit-api` (`type: web`, `runtime: node`, `rootDir: server`, `buildCommand: npm ci && npx prisma generate`, `startCommand: npx prisma migrate deploy && node src/server.js`, `healthCheckPath: /api/health`, placeholder `sync: false` env vars for `DATABASE_URL`, `JWT_SECRET`, `GOOGLE_CLIENT_ID`, `CLOUDINARY_*`, `SMTP_*`, `CLIENT_ORIGIN`, `CLIENT_URL`, `COOKIE_SAME_SITE=none`, `ALLOWED_EMAIL_DOMAINS`).
     * `findit-web` (`type: web`, `runtime: static`, `rootDir: client`, `buildCommand: npm ci && npm run build`, `staticPublishPath: dist`, SPA rewrite rule `/* -> /index.html`, placeholder `VITE_GOOGLE_CLIENT_ID` and `VITE_API_BASE_URL`).
4. **Create `client/vercel.json`:**

   ```json
   {
     "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
   }
   ```
5. **Create `server/scripts/smoke-test.js`** (and add `"smoke": "node scripts/smoke-test.js"` to `server/package.json`):
   * Reads `BASE_URL` from `process.argv[2] || process.env.SMOKE_BASE_URL || 'http://localhost:4000'`.
   * Verifies:
     1. `GET ${BASE_URL}/api/health` -> `200`, `status === 'ok'`, `db === 'up'`, `pgvector === true`, no `x-powered-by` header.
     2. `GET ${BASE_URL}/api/items` -> `200`, returns `{ items: Array }`.
     3. `GET ${BASE_URL}/api/auth/me` (unauthenticated) -> `401`.
   * Exits `0` with a clean pass summary or `1` with failure details.

---

### Phase 4: Dependency Audit & Documentation

1. Run `npm audit --omit=dev` in `server/` and `client/` (note any remaining advisories in `DEPLOYMENT.md` if they require breaking major upgrades).
2. Create root `README.md`:
   * Concise overview of FindIt, core features (AI CLIP matching, verification-question privacy gate, Google Sign-In), tech stack, local development quickstart (Docker Postgres + `server` + `client`), and test commands.
3. Create root `DEPLOYMENT.md`:
   * Step-by-step checklist for:
     1. **Database (Neon / Supabase):** create Postgres DB, verify `vector` extension is enabled, copy pooled/direct `DATABASE_URL`.
     2. **Cloudinary:** copy Cloud Name, API Key, API Secret.
     3. **Google Cloud Console:** add live frontend URL (e.g., `https://findit.vercel.app`) to **Authorized JavaScript Origins** on your OAuth 2.0 Web Client ID.
     4. **Backend (Render / Railway):** set all production env vars (`COOKIE_SAME_SITE=none`, `TRUST_PROXY=1`, `CLIENT_ORIGIN=https://...`, `JWT_SECRET` 32+ random chars).
     5. **Frontend (Vercel / Render Static):** set `VITE_API_BASE_URL` and `VITE_GOOGLE_CLIENT_ID`.
     6. **Post-Deploy Verification:** run `cd server && node scripts/smoke-test.js https://your-api.onrender.com` and complete a manual end-to-end test (Google Login -> Post Found Item -> Post Lost Item -> Verify AI Match -> Submit & Approve Claim -> Confirm Email Exchange).

---

## 4. Final Verification Checklist (Must All Pass Before Finishing)

Run these commands and confirm all succeed:

1. `cd server && npm test` -> **All** Day 1–5 tests (`health`, `auth`, `items`, `matching`, `claims`, `security`) pass with exit code `0`.
2. `cd client && npm test` -> 100% of Vitest tests pass with exit code `0`.
3. `cd client && npm run build` -> Vite production build succeeds with exit code `0`.
4. Confirm `.env` and `.env.test` are ignored by `.gitignore` and never committed.