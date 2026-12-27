# FindIt v2.0

FindIt is a **\$0-forever** campus lost-and-found platform powered by dual-modality CLIP embeddings, **4-Signal Reciprocal Rank Fusion (RRF)** matching, an OOM-proof PostgreSQL job queue with isolated ML subprocesses, client-side privacy/EXIF redaction, and zero-trust cryptographic handoff verification.

## Architecture Overview

- **Frontend (`client/`):** React 18, Vite 6, Tailwind CSS, React Router v6, `@react-oauth/google`, `qrcode`, `JetBrains Mono` tabular numerals, installable PWA (`manifest.webmanifest`), deployed on **Vercel** with a first-party `/api/*` rewrite (`client/vercel.json`).
- **Backend (`server/`):** Node.js 22 ESM, Express 4 (`createApp` DI factory), Prisma 6 ORM, PostgreSQL 16 + `pgvector` + `pg_trgm` + `pgcrypto` (Neon/Supabase compatible), Multer, Cloudinary, `sharp`, `@huggingface/transformers`, Nodemailer, deployed on **Render**.
- **CI/CD (`.github/workflows/ci.yml`):** Automated GitHub Actions pipeline running `pgvector/pgvector:pg16`, idempotent migrations, server integration + security tests, the 30-case synthetic-vector ranking logic test, client Vitest suite, and Vite production build.

## Key v2.0 Capabilities

- **Durable Postgres Queue & Isolated ML Subprocess:** `background_jobs` queue using `SELECT ... FOR UPDATE SKIP LOCKED`, exponential backoff, dead-letter queue, and stale-lock reaper. Heavy CLIP ONNX inference runs inside a short-lived forked subprocess (`server/src/workers/embed-runner.js`, `--max-old-space-size=256`) coordinated by a singleton mutex so native heap is returned to Linux after each batch or one-shot task.
- **Dual-Modality CLIP + 4-Signal RRF Matching:** Combines Visual HNSW (`image_embedding`), Text HNSW (`text_embedding`), `pg_trgm` lexical similarity, CIELAB $\Delta E_{76}$ color matching/conflict penalties, campus zone proximity (`campusZones.js`), category match, and temporal plausibility. Stores explainable `match_reasons` JSONB and `confidence_tier` (`strong` / `likely` / `possible`).
- **Client-Side Privacy & Compression Studio:** Auto-compresses up to 15 MB phone photos under 4 MB while stripping EXIF GPS metadata, provides an interactive **Canvas PII Redaction/Blur Tool**, and offers **Auto-Fill from Photo** (zero-shot category + dominant colors + suggested verification question).
- **1-Round Blind Clarification & Cryptographic Handoff:** Finders can ask one blind follow-up question (`needs_info` → `pending`) without exposing emails. Upon approval, claimants receive a 6-digit `AES-256-GCM`-encrypted PIN (and QR code) verified against its `HMAC-SHA256` hash (`timingSafeEqual`) with 5-attempt lockout protection.
- **Campus Discovery, Posters & Ops:** Public recovery impact strip, **Search by Photo** (in-memory only), `/` search shortcut, **WhatsApp PNG (`1080×1350`) + printable QR flyers**, live **SSE notifications** with automatic 20s polling fallback, community abuse reporting (auto-quarantine at 3 open reports), and `/admin` ops console.

## Local Development Quickstart

### 1. Start PostgreSQL (`pgvector`)

```bash
docker compose up -d --wait
```

> Compose maps Postgres to host port **`5433`** (`5433:5432`) to avoid conflicting with a local Windows PostgreSQL service on `5432`.

### 2. Configure & Run Backend

```bash
cd server
npm install
npm run db:generate
npm run db:migrate
npm run db:migrate:test
npm run db:seed:demo
npm run dev
```

### 3. Configure & Run Frontend

```bash
cd client
npm install
npm run dev
```

## Verification & Evaluation

```bash
# Backend integration, queue, RRF, handoff, admin, and security tests
cd server && npm test

# 30-case ranking logic test using synthetic vectors (does not measure real CLIP model accuracy)
cd server && npm run eval:matching

# Frontend unit & component tests
cd client && npm test

# Frontend production build
cd client && npm run build
```

See [DEPLOYMENT.md](./DEPLOYMENT.md) for Vercel + Render + Postgres deployment instructions.
