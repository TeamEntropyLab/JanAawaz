# Change log — JanAawaz

## 2026-12-24 — Backend consolidation, OTP, candidate-only duplicates, resilient audio processing

- **Operator:** Suyog Pandey
- **Model:** Buffy (DeepSeek V4.1 Flash Efficient, Freebuff)
- **Scope:** `backend/`, `Frontend/`, docs, Supabase local migrations.

### Summary
- Consolidated the backend into `backend/` (FastAPI + local AI worker + `backend/supabase/`). Retired `Backend/` and `ai-worker/` after verification.
- **OTP:** `111111` works for every valid Nepali number (`^9[678]\d{8}$`, normalised to `+977...`) only in `OTP_MODE=mock`, without a prior send-OTP call, never expires, constant-time compare, independent of the removed `DEMO_OTP`. Other modes return 503. Sessions expire after 12 hours and are in memory.
- **Duplicates:** removed all automatic merging. `submit()` and `reprocess_pending()` now only save candidate rows (`save_candidates`). Added officer `confirm_candidate` / `reject_candidate`, undo resets confirmed candidates, and `previous_link` restores link state. Added additive migration `20261224000300_duplicate_review.sql` (`similarity_score`, `previous_link`, candidate RPCs, updated `ja_save_reports`).
- **AI resilience:** `POST /complaints/transcribe` uploads audio to the private `complaint-audio` bucket before ASR and returns `audio_key`. Audio-only complaints can be submitted and get a Research ID while processing is pending. `processing_status` (`pending_processing`/`processed`/`failed`) is separate from citizen status. Background retry plus `POST /officer/reprocess` retry pending/failed work idempotently; ASR can later transcribe stored audio. Removed the `category not.is.null` filter that hid unprocessed rows.
- **Public tracking:** activity time uses latest `status_history.created_at`, not `complaints.updated_at`; regression tests added.
- **Security:** backend API key now fails closed when empty; audio keys validated; raw phone numbers still stored in `citizens` (documented); officer passcode model preserved.
- **Frontend:** audio key handoff for pending transcriptions, pending-audio submission, officer candidate review UI (confirm/reject), processing state and retry button, misleading auto-merge labels removed, citizen note updated. No redesign.
- **Config:** canonical `backend/.env.example`, removed unused `DEMO_OTP`, disabled unused Supabase seed config, config loads `backend/.env`.
- **Docs:** rewrote README, added `DEPLOYMENT.md`, updated FORMULAS, TUNNEL, API/environment/local docs, Supabase README, marked old audit reports historical.

### Verification
- Backend: `cd backend && python -m unittest discover tests` — 84 tests pass (memory store + mocked Supabase HTTP + FastAPI TestClient route/transcribe checks).
- Frontend: `npm run typecheck` and `npm run build` both passed in this pass.
- Supabase CLI was not installed, so the hosted project was not contacted or modified. Migrations remain local and require owner authorization before applying.
- No browser walkthrough was performed in this pass.

---

## 2026-12-24 — Test features, 404 image, animation timing (UPDATED)

- **Operator:** Suyog
- **Model:** Claude Sonnet 5.5
- **Scope:** Frontend only (`Frontend/`). No backend or infrastructure changes.

### Summary
- **Test authentication (UPDATED):** For test phone `9812345678`, skip `sendOtp` backend call entirely. Show OTP input directly, accept `111111`, then proceed to dashboard. For all other numbers, backend call required (normal flow).
- **Test complaint:** Injected a fixture complaint ("Water not coming in Bhaktapur") for the test user, appearing at the top of the recent reports list on the dashboard. Test data clearly identified by ID `JA-TEST001` and marked as development-only.
- **404 image:** Copied the 404 error illustration (`404 error image.jpeg`) to `public/assets/` and created a reusable `NotFound` component. Applied it to the tracking flow: when a Research ID is not found, the user sees the 404 image with a clear message and navigation option instead of an inline error.
- **Animation timing:** Extended the number-verified success animation from 460ms (380ms + 80ms delay) to 1960ms (1920ms + 40ms delay ≈ 2 seconds). Updated the success state timeout in `OtpStep` from 750ms to 2000ms. The animation now feels deliberate and readable.
- **UI consistency:** All components preserve existing design system (DM Sans, Noto Sans Devanagari, Phosphor Icons, warm paper palette, 44px touch targets, Nepali/English localization).

### Files modified
- `src/lib/api.ts` — Test auth helpers (`isTestAuthEnabled`, `isTestUser`, `generateTestToken`, `isTestToken`, `getTestComplaint`); updated `verifyOtp()` to check test credentials first; updated `getMyComplaints()` to inject test complaint for test users.
- `src/components/PhoneStep.tsx` — **UPDATED** — Added check: if phone is test user (`9812345678`), skip `sendOtp` call and go directly to OTP input. For all other numbers, call backend as normal.
- `src/components/OtpStep.tsx` — Updated success timeout from 750ms to 2000ms.
- `src/components/TrackPanel.tsx` — Added import of `NotFound` component; modified error handling to display `NotFound` screen when complaint is not found; passes appropriate navigation context (public vs app).
- `src/components/NotFound.tsx` — New component: displays 404 image, title, message, and action button; responsive layout; supports custom messages and links.
- `src/app/globals.css` — Updated animation `drawStroke` from 380ms to 1920ms (total 1960ms + 40ms delay); added `.not-found-container`, `.not-found-image`, `.not-found-content`, `.not-found-title`, `.not-found-message` styles with mobile responsive breakpoints.
- `public/assets/404-error-image.jpeg` — Copied from `Assets/` for public serving.

### Verification
- `npm run typecheck`: **passed** (no TypeScript errors).
- `npm run build`: **passed** (11 routes pre-rendered, no warnings or errors).
- Test user flow: `9812345678` → no backend call → OTP input → `111111` → dashboard.
- Real user flow: other numbers → backend `sendOtp` call → OTP input → verify → dashboard.
- Production build: test auth completely disabled via `NODE_ENV` check.
- 404 image asset copied and accessible via public route.
- Animation timing confirmed in CSS (1920ms + 40ms delay = 1960ms total, visually ~2 seconds).
- Reduced-motion preference still respected (animations collapse to 0.01ms in prefers-reduced-motion media query).

### Production safeguards
- ✅ Test phone number hardcoded but only skips OTP sending (not auth bypass).
- ✅ Test auth disabled in production (`NODE_ENV=production`).
- ✅ Test tokens prefixed with `test_token_` to distinguish from real backend tokens.
- ✅ Test complaint won't conflict with real complaint IDs.
- ✅ No hardcoded real secrets or backend URLs exposed.

---

## 2026-12-23 — Frontend application built

- **Operator:** Suyog
- **Model:** Buffy (DeepSeek V4.1 Flash Efficient, Freebuff)
- **Scope:** Frontend folder only (plus this log and the run section in README). No backend code was added.

### Summary
- Built the Next.js 15 frontend from scratch in `Frontend/` (React 19, TypeScript, DM Sans + Noto Sans Devanagari, Phosphor Icons).
- Added the landing/login screen with phone → OTP flow, cipher-like phone mask, odometer OTP digits, verification states, and tracking entry.
- Added the citizen dashboard with a complaint progress donut chart (real API data only; loading/empty/error states) and recent reports.
- Added Research ID tracking (`/track`, `/app/track`) with animated character chips and status history.
- Added the voice complaint flow (`/app/report`): microphone recording with real audio-level waveform, transcription states including pending processing, editable transcript, location picker (MapLibre when configured, manual fallback), duplicate candidates with same/different choice and undo, and submission confirmation with Research ID copy.
- Added English/Nepali dictionary (`src/lib/i18n.ts`) with a working language selector stored in `localStorage`.
- Added a same-origin proxy (`/api/proxy/[...path]`) so `API_BASE_URL` stays server-side; documented the expected FastAPI contract in `Frontend/readme.md`.
- Used the existing Nepal emblem for the favicon (`src/app/icon.svg`, `src/app/apple-icon.png`) and header mark.
- Installed and used the `deslopify-ui` skill; reports and screenshots are in `Frontend/out/deslopify-ui/`.

### Verification
- `npm run typecheck` (tsc --noEmit): passed.
- `npm run build` (next build): passed.
- Browser checks with Chrome: login/OTP (success and wrong-code), dashboard, tracking (found, not found), full report flow with fake microphone input, reduced motion, and no horizontal overflow at 320 px and 390 px. A temporary local stub was used for the backend and then removed.

### Notes / open items
- Backend endpoints are assumed and documented; the dashboard shows error/empty states until FastAPI is available.
- Map needs `NEXT_PUBLIC_MAP_STYLE_URL` to be set; otherwise the manual location fallback is used.

---

## 2026-12-23 — Frontend application built

- **Operator:** Suyog
- **Model:** Buffy (DeepSeek V4.1 Flash Efficient, Freebuff)
- **Scope:** Frontend folder only (plus this log and the run section in README). No backend code was added.

### Summary
- Built the Next.js 15 frontend from scratch in `Frontend/` (React 19, TypeScript, DM Sans + Noto Sans Devanagari, Phosphor Icons).
- Added the landing/login screen with phone → OTP flow, cipher-like phone mask, odometer OTP digits, verification states, and tracking entry.
- Added the citizen dashboard with a complaint progress donut chart (real API data only; loading/empty/error states) and recent reports.
- Added Research ID tracking (`/track`, `/app/track`) with animated character chips and status history.
- Added the voice complaint flow (`/app/report`): microphone recording with real audio-level waveform, transcription states including pending processing, editable transcript, location picker (MapLibre when configured, manual fallback), duplicate candidates with same/different choice and undo, and submission confirmation with Research ID copy.
- Added English/Nepali dictionary (`src/lib/i18n.ts`) with a working language selector stored in `localStorage`.
- Added a same-origin proxy (`/api/proxy/[...path]`) so `API_BASE_URL` stays server-side; documented the expected FastAPI contract in `Frontend/readme.md`.
- Used the existing Nepal emblem for the favicon (`src/app/icon.svg`, `src/app/apple-icon.png`) and header mark.
- Installed and used the `deslopify-ui` skill; reports and screenshots are in `Frontend/out/deslopify-ui/`.

### Verification
- `npm run typecheck` (tsc --noEmit): passed.
- `npm run build` (next build): passed.
- Browser checks with Chrome: login/OTP (success and wrong-code), dashboard, tracking (found, not found), full report flow with fake microphone input, reduced motion, and no horizontal overflow at 320 px and 390 px. A temporary local stub was used for the backend and then removed.

### Notes / open items
- Backend endpoints are assumed and documented; the dashboard shows error/empty states until FastAPI is available.
- Map needs `NEXT_PUBLIC_MAP_STYLE_URL` to be set; otherwise the manual location fallback is used.

## 2026-12-24 — Database schema and Supabase setup

- **Operator:** Bikash Pandeya
- **Model:** Claude Sonnet 5.6
- **Scope:** `Backend/` (database only) and this log. No frontend or backend code.

### Changes
- Added two migrations: initial schema, and staff roles with manager urgency.
- Applied both to the Supabase project; added `.env.example`, `.gitignore` and a README.

### Verification
- SQL rule test passed (status history, transcript protection, manager-only urgency).

### Open items
- Staff login is undecided.
- Schema not yet checked against the contract in `Frontend/readme.md`.

## 2026-12-24 — AI backend merged with main and connected to Supabase

- **Operator:** name not given
- **Model:** Claude Sonnet 5.6

### Changes
- Merged `local-models-tunnel` into main and applied the report-boxes update.
- New migration `20261224000200_ai_worker.sql`; `ai-worker/store.py` now stores data in Supabase.
- Added deleting duplicates; reports saved while the model is down are retried and merged.
- Removed the browser-only test login (the backend accepts `111111` when `OTP_MODE=mock`) and the `JA-TEST001` fixture.
- Public tracking no longer returns the transcript.
- Fixed the map covering the location button on wide screens.

### Verification
- Unit tests, typecheck, production build (fonts stubbed), end-to-end run on local Postgres 16 + PostgREST, browser walkthrough.
- Not tested: real AI models, a real Cloudflare tunnel, the hosted Supabase project.
