# FindIt — Day 1 Implementation Specification (Backend, Prisma + pgvector, Google Auth)

## 1. Mission & Autonomous Execution Rules

Build the **Day 1** backend foundation for **FindIt** (an AI-matched campus lost-and-found app). You must execute all steps autonomously, verify every checkpoint, and **do not stop** until:

1. Local PostgreSQL 16 + `pgvector` is running via Docker Compose with both `findit_dev` and `findit_test` databases ready.
2. Prisma Client is generated and migrations apply cleanly and idempotently to both `findit_dev` and `findit_test` (including the `vector(512)` column and HNSW index).
3. `GET /api/health` returns `200` with `{ "status": "ok", "db": "up", "pgvector": true }`.
4. All automated Supertest + `node --test` integration tests pass (`npm test` exits `0`).

### Out of Scope for Day 1 (Do NOT implement yet)

* Item CRUD endpoints, Multer/Cloudinary image uploads, or Transformers.js CLIP embeddings (Day 2).
* Cosine similarity matching, claim workflows, or Nodemailer alerts (Day 3).
* React/Vite frontend screens (Day 4).
* Production deployment manifests (Day 5).

---

## 2. Tech Stack & Conventions

* **Runtime:** Node.js 20+ LTS, Plain JavaScript with ESM (`"type": "module"`).
* **Repo Layout:** Monorepo (`server/` + root `docker-compose.yml`; `client/` will be added on Day 4).
* **Framework:** Express 4.x (`createApp` factory pattern for offline Supertest execution).
* **Database & ORM:** PostgreSQL 16 + `pgvector` (`pgvector/pgvector:pg16`), **Prisma ORM** (`prisma` + `@prisma/client`).
* **Auth:** `google-auth-library` (`OAuth2Client.verifyIdToken`) + `jsonwebtoken` (HS256, 7d expiry) stored in an `httpOnly` cookie (`findit_token`).
* **Validation & Security:** `zod`, `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, `dotenv`.
* **Testing:** Built-in `node --test` + `node:assert/strict` + `supertest`.

---

## 3. Target Directory Structure

```text
.
├── .gitattributes
├── .gitignore
├── docker-compose.yml
├── docker/
│   └── init-databases.sql
├── postman/
│   └── FindIt-Day1.postman_collection.json
└── server/
    ├── .env.example
    ├── .env                       # local dev (gitignored)
    ├── .env.test                  # local test (gitignored)
    ├── package.json
    ├── prisma/
    │   ├── schema.prisma
    │   └── migrations/
    │       └── <timestamp>_init/
    │           └── migration.sql
    ├── src/
    │   ├── app.js                 # createApp({ prisma, verifyGoogleToken, env })
    │   ├── server.js              # boots HTTP server + graceful shutdown
    │   ├── config/
    │   │   └── env.js             # Zod fail-fast env validation
    │   ├── db/
    │   │   └── prisma.js          # shared PrismaClient singleton + disconnect
    │   ├── middleware/
    │   │   ├── errorHandler.js
    │   │   ├── rateLimit.js
    │   │   ├── requireAuth.js
    │   │   └── validate.js
    │   ├── repositories/
    │   │   └── user.repository.js
    │   ├── services/
    │   │   ├── googleAuth.service.js
    │   │   └── jwt.service.js
    │   ├── controllers/
    │   │   └── auth.controller.js
    │   └── routes/
    │       ├── health.routes.js
    │       └── auth.routes.js
    └── tests/
        ├── health.test.js
        └── auth.test.js
```

---

## 4. Phase-by-Phase Implementation Plan

### Phase 1: Monorepo Scaffold & Docker PostgreSQL (`pgvector`)

1. Create `.gitattributes` enforcing LF line endings for `*.sql` and `*.sh` (prevents Windows CRLF issues in Docker):

   ```gitattributes
   *.sql text eol=lf
   *.sh text eol=lf
   ```
2. Create root `.gitignore` ignoring `node_modules/`, `.env`, `.env.test`, `*.log`, `.DS_Store`, `coverage/`.
3. Create `docker/init-databases.sql`:

   ```sql
   CREATE DATABASE findit_test;
   \c findit_dev
   CREATE EXTENSION IF NOT EXISTS vector;
   CREATE EXTENSION IF NOT EXISTS pgcrypto;
   \c findit_test
   CREATE EXTENSION IF NOT EXISTS vector;
   CREATE EXTENSION IF NOT EXISTS pgcrypto;
   ```
4. Create root `docker-compose.yml`:
   * Image: `pgvector/pgvector:pg16`
   * Container name: `findit-postgres`
   * Env: `POSTGRES_USER=findit`, `POSTGRES_PASSWORD=findit_dev_password`, `POSTGRES_DB=findit_dev`
   * Port: `5432:5432`
   * Volumes: named volume `findit_pgdata:/var/lib/postgresql/data` and `./docker/init-databases.sql:/docker-entrypoint-initdb.d/init-databases.sql:ro`
   * Healthcheck: `pg_isready -U findit -d findit_dev` (interval 5s, timeout 5s, retries 10).
5. Initialize `server/package.json` with `"type": "module"` and install:
   * Dependencies: `express`, `@prisma/client`, `google-auth-library`, `jsonwebtoken`, `cookie-parser`, `cors`, `helmet`, `express-rate-limit`, `zod`, `dotenv`
   * DevDependencies: `prisma`, `supertest`
6. Add npm scripts in `server/package.json`:
   * `"dev": "node --watch src/server.js"`
   * `"start": "node src/server.js"`
   * `"db:generate": "prisma generate"`
   * `"db:migrate": "prisma migrate deploy"`
   * `"db:migrate:dev": "prisma migrate dev"`
   * `"db:migrate:test": "node -e \"import('dotenv').then(d=>{d.config({path:'.env.test',override:true});import('child_process').then(cp=>cp.execSync('npx prisma migrate deploy',{stdio:'inherit',env:process.env}))})\""`
   * `"test": "node --test tests/*.test.js"`
7. Create `server/.env.example`, `server/.env`, and `server/.env.test`:

   ```env
   NODE_ENV=development
   PORT=4000
   DATABASE_URL=postgresql://findit:findit_dev_password@localhost:5432/findit_dev?schema=public
   CLIENT_ORIGIN=http://localhost:5173
   GOOGLE_CLIENT_ID=replace-with-google-client-id.apps.googleusercontent.com
   JWT_SECRET=replace-with-a-secure-random-string-at-least-32-chars-long
   COOKIE_SAME_SITE=lax
   ALLOWED_EMAIL_DOMAINS=
   ```
   * In `server/.env.test`, set `NODE_ENV=test`, `DATABASE_URL=.../findit_test?schema=public`, `JWT_SECRET=test_jwt_secret_that_is_at_least_32_characters_long`, `GOOGLE_CLIENT_ID=test-google-client-id`, `ALLOWED_EMAIL_DOMAINS=`.

---

### Phase 2: Env Validation & Prisma Schema (`pgvector`)

1. Implement `server/src/config/env.js` using Zod:
   * Validates `NODE_ENV` (`development | test | production`, default `development`), `PORT` (coerced number, default `4000`), `DATABASE_URL` (non-empty string), `CLIENT_ORIGIN` (URL string, default `http://localhost:5173`), `GOOGLE_CLIENT_ID` (non-empty string), `JWT_SECRET` (`min(32)`), `COOKIE_SAME_SITE` (`lax | strict | none`, default `lax`), `ALLOWED_EMAIL_DOMAINS` (optional string parsed into lowercase trimmed string array, empty array if blank).
   * Export `loadEnv(source = process.env)` so tests can pass overrides cleanly.
2. Create `server/prisma/schema.prisma`:
   * Enable `postgresqlExtensions` preview feature on `generator client`:

     ```prisma
     generator client {
       provider        = "prisma-client-js"
       previewFeatures = ["postgresqlExtensions"]
     }
     
     datasource db {
       provider   = "postgresql"
       url        = env("DATABASE_URL")
       extensions = [pgvector(map: "vector"), pgcrypto]
     }
     ```
   * Define enums and models (mapped to clean snake_case table/column names):
     * `User` (`@@map("users")`): `id` (`String @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`), `googleSub` (`String @unique @map("google_sub")`), `email` (`String @unique`), `name` (`String`), `avatarUrl` (`String? @map("avatar_url")`), `role` (`String @default("student")`), `createdAt`, `updatedAt`, relations to `items` and `claims`.
     * `ItemType` enum (`lost`, `found`) and `ItemStatus` enum (`open`, `claimed`, `resolved`, `archived`).
     * `Item` (`@@map("items")`): `id` (`Uuid`), `userId` (`Uuid`), `type` (`ItemType`), `title`, `description`, `category`, `location`, `imageUrl` (`String?`), `imagePublicId` (`String?`), `verificationQuestion` (`String?`), `status` (`ItemStatus @default(open)`), `embedding` (`Unsupported("vector(512)")?`), `createdAt`, `updatedAt`, relations to `user`, `lostMatches`, `foundMatches`, `claims`.
     * `MatchStatus` enum (`suggested`, `dismissed`, `confirmed`).
     * `Match` (`@@map("matches")`): `id` (`Uuid`), `lostItemId` (`Uuid`), `foundItemId` (`Uuid`), `similarityScore` (`Float`), `status` (`MatchStatus @default(suggested)`), `notifiedAt` (`DateTime?`), `createdAt`, `@@unique([lostItemId, foundItemId])`.
     * `ClaimStatus` enum (`pending`, `approved`, `rejected`).
     * `Claim` (`@@map("claims")`): `id` (`Uuid`), `itemId` (`Uuid`), `claimantId` (`Uuid`), `answer` (`String`), `status` (`ClaimStatus @default(pending)`), `createdAt`, `reviewedAt` (`DateTime?`).
3. Generate the initial migration with `--create-only`:
   * Run `npx prisma migrate dev --create-only --name init`.
   * Append the HNSW vector index to the end of the generated `migration.sql`:

     ```sql
     CREATE INDEX IF NOT EXISTS idx_items_embedding_hnsw
       ON "items" USING hnsw ("embedding" vector_cosine_ops);
     ```
   * Apply migrations to both `findit_dev` (`npm run db:migrate`) and `findit_test` (`npm run db:migrate:test`), and run `npm run db:generate`.
4. Create `server/src/db/prisma.js` exporting a singleton `prisma` instance and a `disconnectPrisma()` helper.

---

### Phase 3: Express Core, Security Middleware & Health Endpoint

1. `server/src/middleware/validate.js`:
   * `validate({ body, query, params })` using Zod `safeParse`; forwards `ZodError` to `next(err)`.
2. `server/src/middleware/errorHandler.js`:
   * Exports `AppError` (`statusCode`, `code`, `message`).
   * Maps `ZodError` -> `400 { error: "Validation failed", details: err.flatten() }`.
   * Maps `AppError` -> `err.statusCode { error: err.message, code: err.code }`.
   * Maps unknown errors -> `500 { error: "Internal server error" }` (never leak stack traces in `production`).
3. `server/src/middleware/rateLimit.js`:
   * Exports `createAuthRateLimiter(env)`: `20` requests per `15` minutes per IP (`standardHeaders: true`, `legacyHeaders: false`), bypassed (`skip: () => env.NODE_ENV === 'test'`) in tests.
4. `server/src/routes/health.routes.js`:
   * `GET /api/health`: runs `await prisma.$queryRaw\`SELECT 1\``and checks`pg_extension`for`extname = 'vector'\`.
   * Returns `200 { status: "ok", db: "up", pgvector: true }` (or `503` if DB is unreachable).

---

### Phase 4: Google Auth, JWT Cookie & User Endpoints

1. `server/src/services/googleAuth.service.js`:
   * Exports `createGoogleTokenVerifier(googleClientId)` returning an async function `verifyGoogleToken(idToken)` using `OAuth2Client.verifyIdToken({ idToken, audience: googleClientId })`.
   * Extracts `{ sub, email, email_verified, name, picture }`. Throws `AppError(401, 'INVALID_GOOGLE_TOKEN', 'Invalid or expired Google token')` on verification failure.
2. `server/src/services/jwt.service.js`:
   * Cookie name constant: `AUTH_COOKIE_NAME = 'findit_token'`.
   * `signAuthToken(user, env)`: signs `{ sub: user.id, email: user.email, role: user.role }` with `env.JWT_SECRET`, `expiresIn: '7d'`, `algorithm: 'HS256'`.
   * `verifyAuthToken(token, env)`: verifies token or throws `AppError(401, 'INVALID_TOKEN', 'Invalid or expired session')`.
   * `getCookieOptions(env)`: returns `{ httpOnly: true, secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none', sameSite: env.COOKIE_SAME_SITE, path: '/', maxAge: 7 * 24 * 60 * 60 * 1000 }`.
3. `server/src/repositories/user.repository.js`:
   * `upsertGoogleUser(prisma, { googleSub, email, name, avatarUrl })`: uses `prisma.user.upsert({ where: { googleSub }, update: { name, avatarUrl, email }, create: { googleSub, email, name, avatarUrl } })`.
   * `findUserById(prisma, id)`: uses `prisma.user.findUnique({ where: { id } })`.
4. `server/src/middleware/requireAuth.js`:
   * Reads `req.cookies[AUTH_COOKIE_NAME]`. If missing -> `401`.
   * Verifies JWT, fetches user via `findUserById`, attaches safe user object (`id, email, name, avatarUrl, role, createdAt`) to `req.user`. If user not found -> `401`.
5. `server/src/controllers/auth.controller.js` & `server/src/routes/auth.routes.js`:
   * `POST /api/auth/google` (rate-limited, Zod validates `{ idToken: z.string().min(1) }`):
     1. Calls injected `verifyGoogleToken(idToken)`.
     2. Rejects `email_verified !== true` with `403 { error: "Google account email is not verified" }`.
     3. If `env.ALLOWED_EMAIL_DOMAINS.length > 0`, checks that the email's domain (lowercased) matches one of the allowed domains; otherwise returns `403 { error: "Email domain is not allowed" }`.
     4. Upserts user in PostgreSQL via Prisma.
     5. Signs JWT, sets `findit_token` cookie, returns `200 { user }`.
   * `GET /api/auth/me` (protected by `requireAuth`): returns `200 { user: req.user }`.
   * `POST /api/auth/logout`: clears `findit_token` cookie with matching `path`, `httpOnly`, `sameSite`, `secure` options; returns `200 { ok: true }`.
6. `server/src/app.js` & `server/src/server.js`:
   * `createApp({ prisma, verifyGoogleToken, env })` wires `helmet()`, `cors({ origin: env.CLIENT_ORIGIN, credentials: true })`, `express.json({ limit: '1mb' })`, `cookieParser()`, `/api/health`, `/api/auth`, 404 handler, and `errorHandler`.
   * `server.js` loads `.env`, creates app, starts listening on `env.PORT`, and handles `SIGINT`/`SIGTERM` by closing HTTP server and disconnecting Prisma.

---

### Phase 5: Automated Integration Tests & Postman Collection

1. Create `server/tests/health.test.js`:
   * Verifies `GET /api/health` returns `200`, `{ status: "ok", db: "up", pgvector: true }`, and Helmet strips `X-Powered-By`.
2. Create `server/tests/auth.test.js` (runs against `findit_test` with a mocked `verifyGoogleToken` injected into `createApp`, cleaning `users` before/after tests):
   * `POST /api/auth/google` with valid token creates user in DB, returns `200 { user }`, and sets `HttpOnly` `findit_token` cookie.
   * Second login with same `googleSub` and updated `name`/`picture` updates the existing user without creating a duplicate row.
   * Missing/empty `idToken` returns `400`.
   * Invalid Google token returns `401`.
   * Unverified email (`email_verified: false`) returns `403`.
   * Disallowed email domain (when `ALLOWED_EMAIL_DOMAINS` is configured to e.g. `['kiit.ac.in']`) returns `403`; allowed domain returns `200`.
   * `GET /api/auth/me` returns `200 { user }` with valid cookie, `401` without cookie, and `401` with tampered cookie.
   * `POST /api/auth/logout` clears cookie; subsequent `GET /api/auth/me` returns `401`.
3. Create `postman/FindIt-Day1.postman_collection.json` with requests for:
   * `GET {{baseUrl}}/api/health`
   * `POST {{baseUrl}}/api/auth/google`
   * `GET {{baseUrl}}/api/auth/me`
   * `POST {{baseUrl}}/api/auth/logout`

---

## 5. Final Verification Checklist (Must All Pass Before Finishing)

Run these commands from the repo root / `server/` and confirm all succeed:

1. `docker compose up -d` -> `findit-postgres` reports `healthy`.
2. `cd server && npm run db:migrate && npm run db:migrate` -> second run is a clean no-op (idempotent).
3. `cd server && npm run db:migrate:test` -> succeeds cleanly.
4. `cd server && npm test` -> 100% of tests pass, exit code `0`.