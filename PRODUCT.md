# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Members of the general local community who have lost or found a physical item and want a trustworthy way to report it, discover likely matches, verify real ownership, and arrange a safe handoff.

Sign-in is open to any verified Google account (no institutional email domain restriction).

## Product Purpose
FindIt helps people report lost or found belongings, spot likely pairs quickly, prove ownership privately before sharing contact details, and confirm physical return with a 6-digit handoff PIN.

Success means more lost items safely reunited with their rightful owners without exposing personal emails, phone numbers, or sensitive details on public listings.

## Positioning
Privacy-first recovery: personal contact details stay strictly hidden until the finder explicitly approves a verification answer, and physical returns are confirmed with a 6-digit handoff PIN (plus scannable QR code).

Smart matching (comparing photos, descriptions, colours, and places) assists discovery in the background without ever exposing private data.

## Operating Context
- Public web app accessed from phones and desktops (`https://findit-web-nine.vercel.app`), with printable and WhatsApp-shareable QR flyers for physical bulletin boards and local chat groups.
- Photos are commonly uploaded straight from phone cameras, dragged-and-dropped on desktop, resized automatically in the browser under 4 MB with location data removed, and optionally blurred for sensitive info (ID cards, wallets) before publishing.
- Safe public handoff desks/locations are suggested when arranging an approved return.
- Note (open transition): Existing backend zone presets (`server/src/config/campusZones.js`) and some UI copy still reference campus/KIIT labels; future updates should account for the broader general local community positioning.

## Capabilities and Constraints
- **Confirmed core flows:**
  - Public browse feed (defaulting to the `Lost` tab, with `Lost | Found` filter, search, category filter, status filter, and Search by Photo; no map/grid switcher and no zone dropdown menus on browse, post, or edit forms).
  - Post Item flow with drag-and-drop photo upload, automatic local resizing (< 4 MB, location data removed), optional redaction canvas, optional auto-fill from photo, and mandatory verification question for `Found` items.
  - Item Detail flow with split hero, custom flat SVG category illustrations when no photo is uploaded, live matching readiness status, chain-of-custody timeline, Share/Print/WhatsApp QR poster modal, `I found this` flow for lost posts, edit post (including uploading/replacing/removing photos), delete, resolve, and community reporting.
  - Privacy-gated claim flow: 1-round blind clarification (`needs_info` -> `pending`), max 3 attempts per user per item, mutual email reveal only after approval, and 6-digit handoff PIN + QR verification.
  - Dashboard (`AI matches | My posts | My claims`) with explainable match reasons and 1-click dismissal feedback.
  - Admin console (role-gated via `ADMIN_EMAILS`) for server health, background queue retries, dismissal feedback counts, and report moderation (dismiss / quarantine / restore).
  - Live in-app notifications (SSE with polling fallback).
- **Durable constraints:**
  - **$0-forever / free-tier hosting:** Frontend on Vercel (with `/api/*` rewrite proxy to backend), backend on Render Free Tier (512 MB RAM, subject to cold starts), PostgreSQL (`pgvector` + `pg_trgm` + `pgcrypto`) on Neon/Supabase, images on Cloudinary.
  - **Plain, friendly UI copy:** Avoid technical jargon in user-facing text (no `RRF`, `CLIP`, `CIELAB`, `EXIF`, `HMAC-SHA256`, `httpOnly`, `pg_trgm`, `SKIP LOCKED`, or similar labels). Keep `README.md` technical.
  - **Honest evaluation copy:** `server/scripts/eval-matching.js` tests ranking logic with synthetic vectors only and does not measure real CLIP model accuracy. Never invent or imply real-world accuracy benchmarks.
  - **Single matching threshold:** `MATCH_SIMILARITY_THRESHOLD=0.55` across env templates, CI, and deployment config.
  - **Existing UI commitments:** Preserve the current mobile stat card layout, search placeholder, default `"Lost"` tab, and SVG fallback illustrations when no photo is uploaded.
- **Explicitly undecided:**
  - Whether/how campus-specific zone names in `campusZones.js` and remaining `"campus"` strings across UI copy will be generalized for broader local communities.
  - Custom domain (currently using `https://findit-web-nine.vercel.app`).

## Brand Commitments
- **Name:** FindIt (`v2.0`).
- **Voice:** Plain, direct, helpful, privacy-reassuring, zero technical jargon.
- **Existing assets:** `client/public/favicon.svg`, `client/public/manifest.webmanifest`, `client/src/components/ItemIllustration.jsx` (custom SVG category illustrations for items without photos).

## Evidence on Hand
- Live production frontend: `https://findit-web-nine.vercel.app` (Vercel, proxies `/api/*` to Render backend `https://findit-gamu.onrender.com`).
- Automated test suites: `server/tests/` (53 passing tests across 11 suites including auth, zone matching, claims, handoff, queue, matching, notifications/admin, security) and `client/src/__tests__/` (25 passing tests across 5 files).
- Synthetic-vector ranking logic test: `server/scripts/eval-matching.js` (`npm run eval:matching`). **Absence:** No real-world labeled photo benchmark or user testimonials exist yet — do not fabricate them.

## Product Principles
1. **Privacy before convenience:** Never expose personal contact details on public views, matches, pending claims, rejected claims, or blind follow-ups; unlock only after explicit approval.
2. **Plain language for everyone:** Every label, badge, and error message should make sense to a non-technical community member in one glance.
3. **Honest about capability and state:** Be transparent when the server is waking up, when matching is still preparing, and what automated tests actually measure.
4. **Resilient on free infrastructure:** Design around Render cold starts, 512 MB memory limits, and Vercel proxy size limits (4 MB images, retryable `GET`s).
5. **Low friction to report and return:** Keep reporting fast (drag-and-drop photo, auto-detected location zone, no unnecessary dropdown clutter) and handoffs unmistakable (6-digit PIN + QR + shareable poster).
