# FindIt Production Deployment Guide

This guide walks through deploying FindIt using **Neon or Supabase (`pgvector`)**, **Cloudinary**, **Google Cloud OAuth**, **Render / Railway** (backend API), and **Vercel / Render Static** (frontend).

---

## 1. Database (Neon or Supabase with `pgvector`)

1. Create a PostgreSQL 16 database on [Neon](https://neon.tech) or [Supabase](https://supabase.com).
2. Enable the required extensions in SQL:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   CREATE EXTENSION IF NOT EXISTS pgcrypto;
   ```
3. Copy your connection string (`DATABASE_URL`). If using Neon pooling, use the direct connection URL for running Prisma migrations (`prisma migrate deploy`) or confirm DDL works cleanly on your endpoint.

---

## 2. Cloudinary (Image Storage)

1. Sign in to [Cloudinary](https://cloudinary.com) and open your Dashboard.
2. Copy:
   - `CLOUDINARY_CLOUD_NAME`
   - `CLOUDINARY_API_KEY`
   - `CLOUDINARY_API_SECRET`
3. Images are uploaded in-memory (no disk temp files) to the `findit/items` folder with automatic resizing/format optimization.

---

## 3. Google Cloud Console (OAuth 2.0)

1. Open **APIs & Services > Credentials** in Google Cloud Console.
2. Create or edit your **OAuth 2.0 Client ID** (type: **Web application**).
3. Under **Authorized JavaScript origins**, add:
   - `http://localhost:5173` (local dev)
   - Your deployed frontend URL, e.g., `https://findit.vercel.app` (exact scheme + host, no trailing slash)
4. Use the exact same Client ID for both backend (`GOOGLE_CLIENT_ID`) and frontend (`VITE_GOOGLE_CLIENT_ID`).

---

## 4. Backend API (Render or Railway)

You can deploy directly using the root [`render.yaml`](./render.yaml) Blueprint or [`server/Dockerfile`](./server/Dockerfile).

Set these environment variables on your backend service:

| Variable | Example / Notes |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `4000` (or platform-assigned port) |
| `TRUST_PROXY` | `1` (required behind Render/Railway proxy for accurate rate limiting and `req.secure`) |
| `COOKIE_SAME_SITE` | `lax` (when using Vercel's `/api` rewrite) or `none` (direct cross-origin) |
| `DATABASE_URL` | `postgresql://...` (Neon/Supabase with `vector` + `pgcrypto`) |
| `JWT_SECRET` | Random 32+ character secret (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `GOOGLE_CLIENT_ID` | `<id>.apps.googleusercontent.com` |
| `ALLOWED_EMAIL_DOMAINS` | Optional comma-separated list, e.g. `kiit.ac.in` |
| `CLIENT_ORIGIN` | Single URL or comma-separated allowlist, e.g. `https://findit.vercel.app` (no `*` wildcard) |
| `CLIENT_URL` | Public frontend URL used inside email links, e.g. `https://findit.vercel.app` |
| `CLOUDINARY_CLOUD_NAME` | From Cloudinary dashboard |
| `CLOUDINARY_API_KEY` | From Cloudinary dashboard |
| `CLOUDINARY_API_SECRET` | From Cloudinary dashboard |
| `MATCH_SIMILARITY_THRESHOLD` | `0.72` |
| `MATCH_MAX_RESULTS` | `5` |
| `SMTP_HOST` | Optional; if blank, falls back to local JSON transport |
| `SMTP_PORT` | `587` |
| `SMTP_SECURE` | `false` (or `true` for port `465`) |
| `SMTP_USER` | Optional SMTP username |
| `SMTP_PASS` | Optional SMTP password |
| `EMAIL_FROM` | e.g., `FindIt Campus <noreply@yourdomain.edu>` |

Startup command runs idempotent migrations before launching the server:

```sh
npx prisma migrate deploy && node src/server.js
```

---

## 5. Frontend (Vercel or Render Static)

- **Vercel:** Set the project root directory to `client/`. [`client/vercel.json`](./client/vercel.json) proxies `/api/*` to Render before the SPA rewrite rule (`/* -> /index.html`). Replace `REPLACE_WITH_YOUR_RENDER_SERVICE.onrender.com` in `client/vercel.json` with your live Render service hostname.
- **First-party cookies on iOS Safari & strict browsers:** When using the Vercel `/api/*` rewrite, leave `VITE_API_BASE_URL` blank on Vercel and set `COOKIE_SAME_SITE=lax` on Render so auth cookies remain first-party across all browsers (including iOS Safari).
- **Render Static:** Handled automatically by `findit-web` in [`render.yaml`](./render.yaml).

Set these environment variables:

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | Leave blank when using the Vercel `/api` rewrite (or set to your Render origin if deploying elsewhere) |
| `VITE_GOOGLE_CLIENT_ID` | Exact same Google OAuth Web Client ID |

Build command: `npm ci && npm run build` (output: `dist`).

---

## 6. Post-Deploy Verification & Smoke Test

1. Run the live smoke test against your deployed backend:

   ```bash
   cd server
   npm run smoke -- https://findit-api.onrender.com
   ```

   This verifies:
   - `GET /api/health` returns `200` with `{ status: "ok", db: "up", pgvector: true }` and strips `X-Powered-By`.
   - `GET /api/items` returns `200` with an `items` array.
   - `GET /api/auth/me` (unauthenticated) returns `401`.

2. Complete one manual end-to-end check on the deployed site:
   - Sign in with Google on `/login`.
   - Post a **Found** item with a photo and verification question on `/post`.
   - Sign in as a second user and post a matching **Lost** item.
   - Confirm the AI match appears in `/dashboard?tab=matches` without exposing emails.
   - Submit a claim, confirm email stays hidden while `pending`, approve it as the finder, and verify mutual email unlock.
   - Mark the item resolved.

---

## 7. Known Dependency Audit Notes

Output from `npm audit --omit=dev` as of implementation:

- **`server/`:** 4 high-severity transitive advisories inside `prisma` (`@prisma/config` -> `deepmerge-ts` < 8.0.0 and `effect` <= 3.22.0). Remediation requires upgrading to `prisma@7.10.1` (breaking major version change from Prisma 6 `schema.prisma` datasource format). Deferred intentionally post-MVP to preserve Prisma 6 stability; these packages are CLI/build-time tooling rather than HTTP request parsers.
- **`client/`:** 2 advisories (1 moderate, 1 high) inside `react-router` (via `react-router-dom@6.x`) covering SSR `deserializeErrors()`, backslash/tab redirect normalization, and trailing-slash ReDoS in `matchPath`/`matchRoutes`. Remediation requires upgrading to `react-router-dom@7.18.8` (breaking major upgrade). This app is a client-only SPA (no SSR hydration or server `redirect()` loaders); upgrade to React Router v7 in a dedicated post-MVP PR.

## 8. Secret Hygiene

- `.gitignore` excludes `node_modules/`, `.env`, `.env.test`, `*.log`, `.DS_Store`, and `coverage/`.
- Never commit `.env` or `.env.test`. Only `.env.example` templates belong in version control.
