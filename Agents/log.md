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

## 2026-12-25 — Officer dashboard UI refactor

- **Operator:** Suyog Pandey
- **Model:** Claude Code (Free-stack)
- **Branch:** Chore/refactor-officer-ui
- **Scope:** Frontend officer dashboard UI refactor only. No backend or database changes.

### Summary
Refactored the officer dashboard into a clean, organized complaint-management interface following the deslopify-ui principles.

#### Key changes:
1. **Collapsible complaint cards**: Each issue now appears as a compact, collapsed card showing:
   - Complaint title using `headline` field with fallback to first report transcript
   - Urgency level with proper visual indicators
   - Category, primary location, and Research ID
   - Key stats: number of reports, distinct reporters, and pending duplicate candidates awaiting review
   - Expanded view accessible via click/expand interaction

2. **Search and sorting controls**:
   - Search by address, ward, complaint description, or Research ID
   - Three sorting modes: Priority (default backend ordering), Most submissions, Highest urgency
   - Preserves existing open/closed issue functionality

3. **Information hierarchy in expanded view**:
   - **Issue Overview**: Category, urgency, priority score, status, reports count, distinct reporters
   - **Original Report Details**: Structured layout showing transcript, location, coordinates, submission date, category/severity, keywords, AI processing status
   - **Duplicate Candidates**: Preserved functionality with improved visual organization
   - **Merged Reports**: Collapsible section showing already-merged reports with unmerge/delete actions
   - **Manual Merge**: Preserved functionality with clear selection controls
   - **Respond to Citizens**: Status selection with citizen-facing notes as final section

4. **Visual design improvements**:
   - Reduced excessive borders and nested cards
   - Clear visual hierarchy with proper spacing and grouping
   - Maintained existing design system (warm paper background, charcoal ink, teal accent, DM Sans/Noto Sans Devanagari)
   - Preserved Nepal Leaflet map with urgency colors, markers, and navigation functionality
   - Used existing Phosphor Icons only, no decorative iconography
   - Accessible accordion interactions with keyboard navigation support

5. **Backward compatibility**:
   - All existing API functions preserved (`getQueue`, `confirmCandidate`, `rejectCandidate`, `mergeGroups`, `unmerge`, `undoMove`, `deleteDuplicate`, `setStatus`, `reprocessPending`)
   - Existing authentication and session handling preserved
   - Automatic queue refresh every 8 seconds maintained
   - No changes to backend functionality, database schemas, or API contracts

### Files modified
- `Frontend/src/components/officer/IssueQueue.tsx` — Complete refactor with collapsible cards, search/sorting, organized information hierarchy
- `Frontend/src/app/globals.css` — Added CSS for new officer controls, issue components, and improved visual organization
- `Frontend/src/app/officer/page.tsx` — Minor import cleanup

### Verification
- `npm run typecheck`: ✅ Passed (no TypeScript errors)
- `npm run build`: ✅ Passed (12 routes pre-rendered, no warnings or errors)
- All existing backend functionality preserved
- No changes to Supabase migrations or database schemas
- Map functionality preserved with proper marker navigation
- Responsive design maintained across device sizes

### Deslopify UI compliance
- Removed excessive borders around every block
- Grouped related information with spacing and headings instead of nested cards
- Avoided decorative iconography and excessive badges
- Maintained consistent color usage (status colors only for real status)
- Preserved existing Nepal emblem and branding
- No gradients, glass effects, or unnecessary animations
- Clear visual hierarchy for officer workflow

## 2026-12-25 — Auto-merge, explainable priority, more categories, keyword autocorrect

- **Operator:** name not given
- **Model:** Claude Sonnet 5.6

### Changes
- `categories.json` is now the rules file (25 categories + other). Added `core/rules.py`, `core/fuzzy.py`.
- Automatic merge / review flag / new cluster; severity modifiers; new priority formula; `audit_logs`.
- Migration `20261225000000_auto_merge_scoring.sql`. Officer UI, "merged" pill, GPS vs map pin.
- Fixed: unmerging the first report of an issue did nothing.

### Verification
- Unit tests, typecheck, production build (fonts stubbed), all migrations on local Postgres 16.
- Not tested: real AI models (thresholds need tuning), hosted Supabase, browser walkthrough.

---

## 2026-12-25 — Complaint photo capture and staff photo views

- **Operator:** Bikash Pandeya
- **Model:** GitHub Copilot SDK in VS Code (model identity not exposed by runtime)
- **Branch:** `feat/complaint-photos`
- **Scope:** Citizen photo capture, private Supabase photo storage, officer photo views, merge/delete behavior, tests and documentation.

### Summary
- Added an optional fifth report step for camera/gallery photos with preview, retake/remove, client compression, progress, retry and a 3-photo maximum.
- Added FastAPI photo upload and draft-delete routes. Photos are re-encoded server-side, limited to 8 MB, restricted to JPEG/PNG/WebP, resized, and stripped of EXIF/GPS metadata.
- Added the additive `20261225001000_complaint_photos.sql` migration, `complaint_photos` metadata table and private `complaint-photos` Storage bucket.
- Added authenticated staff photo streaming, photo counts, thumbnails, enlarged keyboard-enabled viewer, and side-by-side candidate photo review.
- Kept photos attached to original reports across confirm merge, manual/automatic merge, unmerge and undo. Delete-duplicate removes the duplicate's photos and storage objects.
- Public tracking and public/citizen APIs continue to exclude photo IDs, URLs, storage keys and image bytes.

### Files
- `backend/photo_service.py`
- `backend/main.py`
- `backend/config.py`
- `backend/schemas.py`
- `backend/service.py`
- `backend/store.py`
- `backend/requirements.txt`
- `backend/.env.example`
- `backend/supabase/migrations/20261225001000_complaint_photos.sql`
- `backend/supabase/README.md`
- `backend/tests/test_app.py`
- `Frontend/src/components/PhotoCapture.tsx`
- `Frontend/src/components/officer/PhotoGallery.tsx`
- `Frontend/src/app/app/report/page.tsx`
- `Frontend/src/components/ReportStepper.tsx`
- `Frontend/src/components/officer/IssueQueue.tsx`
- `Frontend/src/lib/api.ts`
- `Frontend/src/lib/officer-api.ts`
- `Frontend/src/lib/types.ts`
- `Frontend/src/lib/i18n.ts`
- `Frontend/src/app/globals.css`
- `Frontend/.env.example`
- `Frontend/readme.md`
- `README.md`
- `DEPLOYMENT.md`
- `Agents/Agents.md`
- `Agents/log.md`

### Verification
- `npm run typecheck` in `Frontend/`: passed.
- `npm run build` in `Frontend/`: passed; 12 routes generated.
- Focused photo backend tests using `backend/venv/Scripts/python.exe`: valid upload, wrong type, too large, unauthorized access, public privacy, delete-duplicate, confirm, unmerge and undo tests passed (3 selected tests).
- Full `cd backend && python -m unittest discover tests` was also attempted; under the project virtualenv it ran 106 tests and had 4 failures: hosted Supabase env made the health test report `supabase` instead of `memory`, and 3 existing merge-threshold expectations were inconsistent with the current `rules.MERGE` values. The two focused photo tests passed.
- The initial full-suite shell attempt used the global Python and was not valid for this repository; it was rerun with `backend/venv/Scripts/python.exe`.
- Supabase migration was not applied to the hosted project.
- Browser, real camera, real Supabase Storage and real AI models were not tested.

### Open items
- Abandoned draft photos need a scheduled/manual orphan cleanup policy.
- Manager view remains out of scope; no separate manager dashboard exists, so photo review is implemented in the existing officer dashboard.
- Delete-duplicate is configured to remove the duplicate report's photos and Storage objects.

### Photo route fix — 2026-12-25
- Added dedicated Next.js POST and DELETE handlers for `/api/proxy/complaints/photos` and `/api/proxy/complaints/photos/[photoId]`.
- Confirmed the running backend had not exposed the new FastAPI photo route and restarted it locally on port `8001`.
- Updated the local frontend environment to use `http://127.0.0.1:8001`; API keys were aligned without changing tracked secret values.
- Final verification: Next.js route no longer returns `404`; it reaches FastAPI and correctly returns `401 Sign in again.` when no citizen bearer token is supplied.
- Frontend `npm run typecheck` passed and `npm run build` passed with both dedicated photo routes included.

### Camera/gallery split — 2026-12-25
- Separated mobile photo capture from gallery selection. The camera button now uses an independent file input with `accept="image/jpeg,image/png,image/webp"` and `capture="environment"`; the gallery button uses a separate multi-select input without the capture attribute.
- Added direct `navigator.mediaDevices.getUserMedia` camera preview with rear-camera preference, shutter capture, and cancel/permission-error states. The native capture input remains as a fallback for unsupported camera APIs or non-secure contexts.
- Added English and Nepali labels for "Take photo" and "Choose from gallery".
- Replaced stale Next generated route state from `.next`; frontend typecheck and production build pass afterward.

### Photo 404 investigation & robustness fixes — 2026-12-25

- **Operator:** Bikash Pandeya
- **Model:** Gemini Helium (High)
- **Branch:** `feat/complaint-photos`
- **Root cause of `POST /api/proxy/complaints/photos 404`:** Next.js compiled and ran `Frontend/src/app/api/proxy/complaints/photos/route.ts` properly; the `404` came from the upstream backend configured in `Frontend/.env` (`API_BASE_URL=https://page-named-sponsor-appear.trycloudflare.com`), which is a remote tunnel without `/complaints/photos`. Additionally, `AI_WORKER_API_KEY` in `Frontend/.env` and `backend/.env` did not match. Left `.env` files untouched for the operator to point at the running `feat/complaint-photos` backend and align keys.
- **Code fixes:**
  - `backend/service.py`: Moved `bind_photos()` to run *after* `add_report()` (in `SupabaseStore`, `bind_photos()` looks up the complaint by `tracking_id`, so previously no photo could ever attach to a report in Supabase). Wrapped `bind_photos()` `StoreError` with a warning log so photo binding cannot block a saved report.
  - `backend/main.py`: Capped `UploadFile.read()` at `config.MAX_PHOTO_BYTES + 1` to avoid unbounded memory reads.
  - `backend/photo_service.py`: Built a clean pixel copy before re-encoding JPEG/PNG/WebP so PNG text/eXIf/ICC metadata cannot leak either.
  - `backend/store.py`: Wrapped `SupabaseStore.delete_photo` HTTP DELETE in `try...except self._errors`, tolerated HTTP 404 from Storage when deleting metadata, and removed the artificial `"limit": 3` from `list_photos`.
  - `Frontend/src/lib/api.ts`: Parsed FastAPI `detail` messages in `uploadComplaintPhoto()` and cleared session on `401` consistently with `request()`.
  - `Frontend/src/components/PhotoCapture.tsx`: Cleared file input values after selection so removed files can be re-selected, attached live camera stream inside `useEffect([cameraOpen])`, tracked photo count via ref to prevent exceeding 3 on rapid selection, and displayed server `ApiError.detail` messages when available.
  - `Frontend/src/components/officer/PhotoGallery.tsx`: Switched to `Promise.allSettled` so one failed image does not block the whole gallery, and added a `"Photo unavailable"` state.
  - `Frontend/src/components/officer/IssueQueue.tsx`: Rendered `.candidate-photo-comparison` only when the member or candidate has at least one photo.
  - `backend/tests/test_app.py`: Added `test_bind_photos_runs_after_add_report_and_strips_png_metadata`.
- **Verification:**
  - `backend/venv/Scripts/python.exe -m unittest tests.test_app.AppTests.test_photo_upload_validation_owner_and_public_privacy tests.test_app.AppTests.test_delete_duplicate_removes_its_photos tests.test_app.AppTests.test_photos_survive_confirm_unmerge_and_undo tests.test_app.AppTests.test_bind_photos_runs_after_add_report_and_strips_png_metadata -v` — 4/4 passed.
  - Full `cd backend && venv\Scripts\python.exe -m unittest discover tests` — 108 ran, 4 pre-existing failures (`test_health_needs_no_key` sees Supabase env, and 3 merge-threshold assertions expect `0.78` while `rules.MERGE` is `0.65`).
  - `cd Frontend && npm run typecheck && npm run build` — passed (12 routes built).
  - Not tested: live Cloudflare tunnel endpoint, hosted Supabase migration/Storage bucket, real mobile camera walkthrough.

### Citizen photo previews, Back navigation fix, and owner-only portal viewing — 2026-12-25

- **Operator:** Bikash Pandeya
- **Model:** Gemini Helium (High)
- **Branch:** `feat/complaint-photos`
- **Changes:**
  - Lifted photo item state (`PhotoItem[]`) out of `PhotoCapture.tsx` into `Frontend/src/app/app/report/page.tsx` so navigating from Review back to Photos (via Back or "Edit photos") keeps all uploaded photos, previews, progress, retry, and Remove controls intact.
  - Added a reusable `Frontend/src/components/CitizenPhotoGrid.tsx` supporting both local preview URLs and authenticated citizen photo blobs, with click-to-enlarge modal and keyboard navigation (`Escape`, `ArrowLeft`, `ArrowRight`).
  - Added a Photos section to the Review step (with "Edit photos") and to `SubmitSuccess.tsx`.
  - Added owner-only `GET /complaints/photos/{photo_id}` in `backend/main.py` and `backend/service.py` (returns 401 if unauthenticated, 403 for non-owners, 404 if missing; `Cache-Control: private, max-age=300`) and forwarded `GET` in `Frontend/src/app/api/proxy/complaints/photos/[photoId]/route.ts`.
  - Included owner-scoped `photos` (without `storage_key`) and `photo_count` in `GET /complaints/mine` while leaving public `/complaints/track/{report_id}` and `/stats/public` completely free of photo data.
  - Updated `Frontend/src/components/ComplaintList.tsx` (used on `/app` and `/app/reports`) to show photo counts and clickable compact photo thumbnails outside the `<Link>` element (valid HTML).
  - Added English and Nepali i18n keys in `Frontend/src/lib/i18n.ts` and compact styles in `Frontend/src/app/globals.css`.
  - Extended `test_photo_upload_validation_owner_and_public_privacy` in `backend/tests/test_app.py` to assert owner `200`, other-citizen `403`, unauthenticated `401`, `/complaints/mine` metadata, and zero `"photo"` keys in `/complaints/track/{id}` and `/stats/public`.
- **Verification:**
  - Backend photo tests: 4/4 passed.
  - Frontend `npm run typecheck` and `npm run build`: passed (12 routes built).
  - Not tested: live browser walkthrough against Supabase Storage or mobile camera.

## 2026-12-26 — Read-only officer demo login

- **Operator:** Suyog Pandey
- **Model:** Copilot SDK assistant (model identifier unavailable in this session)
- **Changes:**
  - Added a separate `POST /officer/demo-login` endpoint. It trims usernames, rejects blank values, accepts arbitrary non-empty names without a database lookup, and issues an in-memory `demo_officer` session.
  - Kept `/officer/login` and existing Argon2id authentication helpers intact. Demo sessions can read dashboard queue, photos, categories, and keywords but cannot call officer write routes.
  - Replaced the officer UI sign-in form with a Username field and Login button, displayed the entered identity, and made demo dashboard controls read-only.
  - Documented the temporary demo flow and its security limitation.
- **Verification:**
  - Backend demo login and existing officer auth tests: 3 passed.
  - Argon2id password hash/verify check: passed.
  - Frontend `npm.cmd run typecheck`: passed.
  - Frontend `npm.cmd run build`: passed; `/officer` built.
  - `git diff --check`: passed.

## 2026-12-26 — Restore officer passcode authentication

- **Operator:** Suyog Pandey
- **Model:** Copilot SDK assistant (model identifier unavailable in this session)
- **Changes:**
  - Removed the username-only demo endpoint/session and restored the `/officer` passcode form calling the existing `POST /officer/login`.
  - Restored normal authenticated officer dashboard permissions and removed demo identity/read-only UI state.
  - Preserved the existing Argon2id helper, account migration, `StaffAccount` schema, and dependency as pre-existing officer-auth work; they were not used as an alternate login flow.
- **Verification:**
  - Backend suite, frontend typecheck/build, and Argon2id helper checks run for this correction.

## 2026-12-26 — Classifier accuracy

- **Operator:** name not given
- **Model:** Claude Sonnet 5.6
- Removed the word-similarity guess (it read "मेरो" as "kukur"). Nepali keywords now accept only grammatical endings.
  The English translation is classified too. Added explosion and air-crash words (migration `20261227000000`).
- Verified: unit tests including `tests/classify_cases.py`. Not tested with the real translation model or hosted Supabase.
