# FindIt — Day 4 Implementation Specification (React + Vite Frontend Screens)

## 1. Mission & Autonomous Execution Rules

Build the **Day 4** React + Vite frontend (`client/`) for **FindIt** inside the existing monorepo alongside `server/`. You must execute all steps autonomously, verify every checkpoint, and **do not stop** until:

1. `client/` is scaffolded with React + Vite + Tailwind CSS + `react-router-dom` + `@react-oauth/google` + `lucide-react` and proxies `/api` to the local Express backend (`http://localhost:4000`).
2. All 5 core screens (`/` Campus Feed, `/login` Google Sign-In, `/post` Post Item, `/items/:id` Item Detail + Claims/Matches, `/dashboard` My Posts / AI Matches / My Claims) are implemented and wired to the live Day 1–3 backend contract.
3. `cd client && npm test` (Vitest + React Testing Library) passes 100% with exit code `0`.
4. `cd client && npm run build` succeeds cleanly with exit code `0`.
5. Existing backend tests (`cd server && npm test`) still pass 100%.

### Critical Pre-Flight Rule

Before writing API calls, **inspect `server/src/routes/` and `server/src/controllers/`** to confirm exact endpoint paths, query parameter names (e.g., pagination/filtering on `GET /api/items`), and response payload shapes (`{ user }`, `{ items, pagination }`, `{ item }`, `{ matches }`, `{ claims }`). Match the live backend contract verbatim.

### Out of Scope for Day 4 (Do NOT implement yet)

* Backend schema or API changes (unless a tiny, backwards-compatible query param like `mine=true` on `GET /api/items` is needed—prefer client-side filtering or checking if `userId` is already supported first).
* WebSockets / SSE real-time notifications.
* Production deployment manifests and final security audit (Day 5).

---

## 2. Tech Stack & Design Direction

* **Framework:** React (ESM, Plain JS) + Vite.
* **Routing:** `react-router-dom` (v6+).
* **Auth:** `@react-oauth/google` posting `{ idToken: credentialResponse.credential }` to `POST /api/auth/google`, with `httpOnly` cookie sessions (`credentials: 'include'`).
* **Styling:** Tailwind CSS + `lucide-react` icons.
* **Visual System (Swiss Grid / Industrial Utility):**
  * Clean campus noticeboard aesthetic: crisp `1px` neutral borders (`border-neutral-200`), high-contrast off-white canvas (`bg-neutral-50`), pure white cards (`bg-white`), and stark charcoal typography (`text-neutral-900`).
  * Monospace metadata (`font-mono tabular-nums`) for timestamps, locations, categories, and AI similarity percentages (`94% MATCH`).
  * Distinct, accessible status badges: `LOST` (amber/rose), `FOUND` (emerald), `CLAIMED` (blue), `RESOLVED` (neutral slate).
  * Mobile-first responsive layout so students can snap/upload photos and answer verification questions comfortably on phones.

---

## 3. Target Directory Structure

```text
client/
├── .env.example
├── .env
├── index.html
├── package.json
├── vite.config.js
├── postcss.config.js
├── tailwind.config.js
└── src/
    ├── main.jsx
    ├── App.jsx
    ├── index.css
    ├── lib/
    │   ├── api.js                       # fetch wrapper (JSON + FormData, credentials: 'include')
    │   └── constants.js                 # CATEGORIES, STATUS_STYLES, MAX_IMAGE_BYTES
    ├── context/
    │   └── AuthContext.jsx              # session hydration (/api/auth/me), login, logout
    ├── components/
    │   ├── ErrorBoundary.jsx
    │   ├── ToastProvider.jsx
    │   ├── Navbar.jsx
    │   ├── ProtectedRoute.jsx
    │   ├── StatusBadge.jsx
    │   ├── FilterBar.jsx
    │   ├── ItemCard.jsx
    │   ├── ClaimForm.jsx
    │   ├── ContactRevealCard.jsx        # renders email ONLY when claim.status === 'approved'
    │   ├── OwnerClaimsPanel.jsx
    │   └── MatchCard.jsx
    ├── pages/
    │   ├── FeedPage.jsx                 # /
    │   ├── LoginPage.jsx                # /login
    │   ├── PostItemPage.jsx             # /post
    │   ├── ItemDetailPage.jsx           # /items/:id
    │   ├── DashboardPage.jsx            # /dashboard
    │   └── NotFoundPage.jsx             # *
    └── __tests__/
        ├── setup.js
        ├── auth-routing.test.jsx
        ├── feed.test.jsx
        ├── post-item.test.jsx
        └── claims-matches.test.jsx
```

---

## 4. Phase-by-Phase Implementation Plan

### Phase 1: Client Scaffold, Proxy, Tailwind & Core Utilities

1. Initialize `client/` as a Vite React app (`"type": "module"`).
2. Install dependencies:
   * Runtime: `react`, `react-dom`, `react-router-dom`, `@react-oauth/google`, `lucide-react`
   * Dev: `vite`, `@vitejs/plugin-react`, `tailwindcss`, `postcss`, `autoprefixer`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`
3. Add scripts to `client/package.json`:
   * `"dev": "vite"`
   * `"build": "vite build"`
   * `"preview": "vite preview"`
   * `"test": "vitest run"`
4. Configure `client/vite.config.js`:
   * React plugin.
   * `server.port = 5173`.
   * `server.proxy = { '/api': { target: process.env.VITE_DEV_PROXY_TARGET || 'http://localhost:4000', changeOrigin: true } }`.
   * Vitest config: `test: { environment: 'jsdom', setupFiles: './src/__tests__/setup.js', globals: true }`.
5. Create `client/.env.example` and `client/.env`:

   ```env
   VITE_GOOGLE_CLIENT_ID=replace-with-google-client-id.apps.googleusercontent.com
   VITE_API_BASE_URL=
   ```
6. Create `client/src/lib/constants.js`:
   * `CATEGORIES`: `['id_card', 'electronics', 'bottle', 'keys', 'bag', 'wallet', 'books', 'clothing', 'other']` with human-readable labels.
   * `MAX_IMAGE_BYTES = 5 * 1024 * 1024`, `ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']`.
7. Create `client/src/lib/api.js`:
   * Exports `ApiError` (`status`, `code`, `message`, `details`).
   * Exports `apiRequest(path, { method = 'GET', body, isFormData = false, signal } = {})`:
     * Uses `const base = import.meta.env.VITE_API_BASE_URL || ''`.
     * Always sets `credentials: 'include'`.
     * Sets `Content-Type: application/json` only when `body` is provided and `!isFormData`.
     * Parses JSON safely; throws `ApiError` on `!res.ok`.
   * Exports clean domain helpers (`authApi`, `itemsApi`, `matchesApi`, `claimsApi`).
8. Create `client/src/components/ErrorBoundary.jsx` and `client/src/components/ToastProvider.jsx` (with `useToast()` hook supporting `success`, `error`, `info`).

---

### Phase 2: Auth Context, App Shell & Login Screen

1. Create `client/src/context/AuthContext.jsx`:
   * On mount, calls `GET /api/auth/me`. On `401`, sets `user = null` quietly.
   * Exposes `{ user, loading, loginWithGoogle(idToken), logout(), refreshUser() }`.
2. Create `client/src/components/ProtectedRoute.jsx`:
   * Shows a clean centered loading state while `loading === true`.
   * Redirects to `/login` with `state={{ from: location }}` if `!user`.
3. Create `client/src/components/Navbar.jsx`:
   * Sticky top bar with `1px` bottom border, `FindIt` wordmark, links to `Browse` (`/`), `Post Item` (`/post`), and `Dashboard` (`/dashboard`).
   * Shows user avatar + name + `Sign Out` button when authenticated, or `Sign In` button when signed out.
   * Responsive mobile toggle menu.
4. Create `client/src/pages/LoginPage.jsx`:
   * Wraps `@react-oauth/google`'s `<GoogleLogin />` button.
   * On success, calls `loginWithGoogle(credentialResponse.credential)` and navigates to `location.state?.from?.pathname || '/dashboard'`.
   * Displays clear inline error messages for `403` (e.g., campus email domain restriction or unverified account) or `401`.
   * If `VITE_GOOGLE_CLIENT_ID` is missing or still the placeholder string, displays a non-crashing setup notice explaining where to add the Google Client ID in `client/.env`.

---

### Phase 3: Campus Feed (`/`) & Post Item (`/post`)

1. Create `client/src/components/StatusBadge.jsx`, `client/src/components/ItemCard.jsx`, and `client/src/components/FilterBar.jsx`:
   * `FilterBar`: segmented control for `All | Lost | Found`, category `<select>`, status `<select>` (`open`, `claimed`, `resolved`, `all`), and debounced keyword search input (`300ms`).
   * `ItemCard`: photo (or clean category placeholder if text-only lost post), `StatusBadge` for `type` & `status`, title, location, relative/formatted date, and poster name. Never renders email.
2. Create `client/src/pages/FeedPage.jsx`:
   * Syncs filters with URL query params (`useSearchParams`), fetches `GET /api/items`, renders loading skeletons, responsive 1/2/3-column grid, empty state with `Post an Item` CTA, and `Previous / Next` pagination controls.
3. Create `client/src/pages/PostItemPage.jsx` (protected):
   * Toggle between `Lost` and `Found` at the top.
   * Fields: `title` (3–120 chars), `category`, `location` (2–160 chars), `description` (5–1000 chars).
   * Conditional `verificationQuestion` field: shown and **required** (5–200 chars) when `type === 'found'`, with helper text explaining how it protects contact details (e.g., *"What sticker is on the back?"*).
   * Photo upload dropzone / `<input type="file" accept="image/jpeg,image/png,image/webp" />` with live thumbnail preview, remove button, client-side MIME + `<= 5 MB` validation, and `URL.revokeObjectURL` cleanup.
   * On submit: builds `FormData`, disables inputs, shows an explicit progress state (*"Uploading photo & running AI visual matching…"*), calls `POST /api/items`, shows success toast, and navigates to `/items/${item.id}`.

---

### Phase 4: Item Detail (`/items/:id`), Verification Gate & Owner Controls

1. Create `client/src/components/ContactRevealCard.jsx`:
   * Renders **only** when `claim.status === 'approved' && Boolean(contact?.email)`.
   * Displays verified name, monospace email, `Copy Email` button (with clipboard feedback), and `mailto:` link.
2. Create `client/src/components/ClaimForm.jsx`:
   * Displays the finder's `verificationQuestion` in a highlighted callout box.
   * Textarea for `answer` (2–500 chars) + submit button calling `POST /api/items/:id/claims`.
   * Handles `409` (already submitted a claim / item no longer open) and `429` (rate limit) cleanly.
3. Create `client/src/components/OwnerClaimsPanel.jsx`:
   * Fetches `GET /api/items/:id/claims` for the item owner.
   * Lists incoming claims with claimant name, verification answer, status badge, and `Approve` / `Reject` buttons for `pending` claims.
   * `Approve` prompts a clear inline confirmation (*"Approving this claim will share your campus email with this claimant and auto-reject other pending claims."*).
   * Once a claim is `approved`, renders `ContactRevealCard` with the approved claimant's email.
4. Create `client/src/pages/ItemDetailPage.jsx`:
   * Fetches `GET /api/items/:id`.
   * Shows full image, metadata, description, and status badges.
   * **If viewer is NOT the owner:**
     * If `item.type === 'found' && item.status === 'open'`: shows `ClaimForm` (or sign-in prompt if logged out).
     * If `item.status !== 'open'`: shows a clear status banner (`Claimed` or `Resolved`).
   * **If viewer IS the owner:**
     * Shows `OwnerClaimsPanel` (for `found` items).
     * Fetches and displays `GET /api/items/:id/matches` using `MatchCard` (with `Dismiss` support).
     * Shows `Mark Resolved` button (`PATCH /api/items/:id/resolve`) when `item.status === 'claimed'`.
     * Shows `Delete Post` button (`DELETE /api/items/:id`) with confirmation, navigating to `/dashboard` on success.
   * Re-fetches item + claims immediately after any approve, reject, or resolve action so UI state never goes stale.

---

### Phase 5: User Dashboard (`/dashboard`) & Vitest Test Suite

1. Create `client/src/components/MatchCard.jsx`:
   * Side-by-side preview of the user's item and the AI-matched counterpart item, with a monospace similarity badge (e.g., `92% MATCH`).
   * Action buttons: `View Item` (links to `/items/:counterpartId`) and `Dismiss` (`PATCH /api/matches/:id` with `{ status: 'dismissed' }`).
2. Create `client/src/pages/DashboardPage.jsx` (protected):
   * URL-synced tabs (`?tab=posts | matches | claims`, defaulting to `matches` or `posts`):
     * **My Posts:** lists items created by `user.id` with status badges and quick links to manage claims/resolve/delete.
     * **AI Matches:** fetches `GET /api/matches`, renders `MatchCard` list with optimistic/refetched removal on `Dismiss`.
     * **My Claims:** fetches `GET /api/claims/mine`, shows item title, submitted answer, status badge, and renders `ContactRevealCard` **only** for `approved` claims.
3. Wire `client/src/App.jsx` with `<GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID || 'missing-client-id'}>`, `<ErrorBoundary>`, `<ToastProvider>`, `<AuthProvider>`, `<BrowserRouter>`, `<Navbar>`, and all routes + `<NotFoundPage />`.
4. Write Vitest + React Testing Library tests in `client/src/__tests__/`:
   * `auth-routing.test.jsx`: unauthenticated visit to `/post` and `/dashboard` redirects to `/login`; authenticated user accesses `/dashboard`.
   * `feed.test.jsx`: renders items from mocked `GET /api/items`, switches `Lost` / `Found` filters, and renders empty state when `items: []`.
   * `post-item.test.jsx`: requires `verificationQuestion` when `Found` is selected (blocks submit when blank), allows `Lost` without `verificationQuestion`, and rejects files `> 5 MB` or non-image MIME types before calling the API.
   * `claims-matches.test.jsx`:
     * Verifies `ContactRevealCard` and email are **not** rendered for `pending` or `rejected` claims.
     * Verifies `ContactRevealCard` **is** rendered with email for an `approved` claim.
     * Verifies clicking `Dismiss` on a match calls `PATCH /api/matches/:id` with `{ status: 'dismissed' }` and removes the card from the list.

---

## 5. Final Verification Checklist (Must All Pass Before Finishing)

Run these commands and confirm all succeed:

1. `cd client && npm test` -> 100% of Vitest tests pass, exit code `0`.
2. `cd client && npm run build` -> Vite production bundle compiles cleanly, exit code `0`.
3. `cd server && npm test` -> All Day 1–3 backend tests still pass, exit code `0`.