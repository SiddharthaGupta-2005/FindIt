# FindIt

FindIt is an AI-matched campus lost-and-found web application. Students sign in with Google, report lost or found items with optional photos, and the backend uses CLIP 512-dimensional embeddings in PostgreSQL (`pgvector`) to surface likely matches automatically while keeping contact emails private behind a verification-question claim workflow.

## Key Features

- **Google Sign-In + `httpOnly` JWT Sessions:** Server-side Google ID token verification (`google-auth-library`), verified-email enforcement, optional campus domain restriction (`ALLOWED_EMAIL_DOMAINS`), and 7-day HS256 JWT stored in an `httpOnly` cookie (`findit_token`).
- **Photo Uploads + Magic-Byte Hardening:** In-memory Multer uploads (5 MB cap, MIME allowlist + JPEG/PNG/WebP magic-byte verification) streamed to Cloudinary (`findit/items`).
- **CLIP Multimodal AI Matching:** Generates normalized 512-dim embeddings via `@huggingface/transformers` (`Xenova/clip-vit-base-patch32`) from images or text, stored in PostgreSQL `vector(512)` with an HNSW cosine-similarity index (`idx_items_embedding_hnsw`).
- **Verification-Question Privacy Gate:** Contact emails stay hidden across public feeds, item details, match lists, and `pending`/`rejected` claims. Emails unlock mutually **only** when a claim is approved atomically inside a `FOR UPDATE` row-locked transaction.
- **Email Notifications:** Non-blocking Nodemailer alerts for matches, new claims, approvals, and rejections (falls back to `jsonTransport` locally when `SMTP_HOST` is blank).
- **Hardened Production Defaults:** `trust proxy`, strict comma-separated CORS allowlist, Helmet headers, global + auth + claim rate limiters, Zod validation, and centralized error handling.

## Architecture

- **Backend (`server/`):** Node.js 20+ ESM, Express 4 (`createApp` dependency-injection factory), Prisma 6 ORM, PostgreSQL 16 + `pgvector`, Multer, Cloudinary, Transformers.js, Nodemailer.
- **Frontend (`client/`):** React 18, Vite 6, Tailwind CSS, React Router v6, `@react-oauth/google`, Lucide icons.
- **Database (`docker-compose.yml`):** `pgvector/pgvector:pg16` hosting `findit_dev` and `findit_test` with `vector` and `pgcrypto` extensions.
- **API Collections (`postman/`):** Day 1, Day 2, and Day 3 Postman collections.

## Local Development Quickstart

### 1. Start PostgreSQL (`pgvector`)

```bash
docker compose up -d --wait
```

> **Note:** On this repo's compose file, Postgres is mapped to host port **`5433`** (`5433:5432`) to avoid conflicting with a local Windows PostgreSQL service on `5432`.

### 2. Configure & Run Backend

```bash
cd server
npm install
npm run db:generate
npm run db:migrate
npm run db:migrate:test
npm run dev
```

Update `server/.env` with real credentials for `GOOGLE_CLIENT_ID`, `JWT_SECRET` (32+ chars), `CLOUDINARY_*`, and optional `SMTP_*`.

### 3. Configure & Run Frontend

```bash
cd client
npm install
npm run dev
```

Set `VITE_GOOGLE_CLIENT_ID` in `client/.env` to match the backend's `GOOGLE_CLIENT_ID`. Vite runs on `http://localhost:5173` and proxies `/api` to `http://localhost:4000`.

## Testing & Verification

```bash
# Backend integration + security regression suites (node --test + Supertest)
cd server && npm test

# Frontend unit & component tests (Vitest + React Testing Library)
cd client && npm test

# Frontend production build
cd client && npm run build

# Live post-deploy smoke test
cd server && npm run smoke -- https://your-api.onrender.com
```

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the step-by-step production deployment guide.
