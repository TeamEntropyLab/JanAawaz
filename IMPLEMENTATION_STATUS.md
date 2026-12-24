# Implementation Status — Backend Consolidation & Integration

**Date:** 2026-12-24
**Branch:** `Refactor/backend`
**Operator:** Suyog Pandey

## Completed

### Consolidation
- Backend Python code and `core/`, `services/`, `data/`, `scripts/`, `tests/` live in `backend/`.
- Supabase config and migrations live in `backend/supabase/migrations/` with preserved names:
  `20261224000000_init.sql`, `20261224000100_staff_roles.sql`, `20261224000200_ai_worker.sql`.
- Added additive local migration `20261224000300_duplicate_review.sql`.
- `backend/config.py` loads `backend/.env`; defaults verified.
- Canonical `backend/.env.example`; removed `DEMO_OTP`; disabled unused Supabase seed config.
- Legacy `Backend/` and `ai-worker/` were retired after verification.

### Authentication (Phase C)
- Universal mock OTP `111111` works for every valid number matching `^9[678]\d{8}$`
  (local, `977...`, `+977...` normalised to `+9779XXXXXXXXX`).
- No prior send-OTP call required; never expires; constant-time compare; independent of
  `DEMO_OTP` (removed); only when `OTP_MODE=mock`; other modes return 503.
- Old five-minute challenge storage removed. Sessions expire after 12 hours; in memory.
- Removed test-phone bypasses from the current frontend (already absent).

### Duplicate handling (Phase D)
- Removed all automatic merging from `submit()` and `reprocess_pending()`.
- Candidate rows are persisted via `store.save_candidates()` / Supabase RPCs, including
  similarity, distance and `citizen_choice`. Citizen answers are signals only.
- Officer routes: `confirm_candidate` (merges older/newer groups, keeps both IDs),
  `reject_candidate` (no merge), `undo` (restores group/link, resets confirmed candidate).
- `previous_link` added for correct undo. Each report keeps its own group/tracking ID until
  an officer confirms.
- Officer UI updated: candidate review with Confirm/Reject, no misleading auto-merge labels.

### AI processing resilience (Phase E)
- `POST /complaints/transcribe` validates size, uploads to private `complaint-audio` bucket
  via `store.store_audio`, returns `audio_key`, then attempts ASR. ASR failure returns pending.
- Audio-only complaints can be submitted with `audio_key` and saved as pending.
- `processing_status` separate from citizen `status`; supports pending_processing/processed/failed.
- Background retry + `POST /officer/reprocess`: transcribes stored audio, embeds, classifies,
  saves candidates, idempotent, restart-safe with persistent store.
- Officer queue includes pending/failed reports; removed `category not.is.null` filter.
- Public tracking activity uses `status_history.created_at`; regression test added.
- Audio retention policy documented as unresolved; no automatic deletion.

### Security / reliability (Phase G)
- `require_api_key` fails closed (503) when `AI_WORKER_API_KEY` is empty; `/health` stays open.
- Audio key format validated; private audio paths never returned by public APIs.
- Raw phone storage preserved and documented; officer passcode model preserved.
- Background thread starts in FastAPI lifespan (import no longer starts models).

### Frontend (Phase F)
- `TranscribeResult.audioKey`, `SubmitPayload.audioKey`; pending audio submission supported.
- `DuplicateCheck` note changed to state that answers are signals and reports are not merged.
- Officer queue shows `processing_status`, has_audio, candidate review/confirm/reject and
  "Retry pending AI work".
- Existing design/components preserved.

### Documentation (Phase H)
- Rewrote `README.md`; added `DEPLOYMENT.md`; updated `FORMULAS.md`, `TUNNEL.md`,
  `Agents/Agents.md`, `Agents/log.md`, `Agents/claude.md`, `docs/LOCAL_DEVELOPMENT.md`,
  `docs/API_REFERENCE.md`, `docs/ENVIRONMENT_VARIABLES.md`, `docs/QUICK_START.md`,
  `backend/README.md`, `backend/supabase/README.md`.
- Old audits labeled historical.

## Verification

- Backend: `cd backend && python -m unittest discover tests` → **84 tests OK**.
- Supabase: CLI not installed; hosted project was **not contacted or modified**. Migrations
  are local only and applying them requires owner authorization.
- Frontend: see final delivery report (typecheck/build run after `npm install`).
- Browser/manual walkthrough: not performed.

## Not completed / open

- Hosted Supabase migration apply and remote verification (needs CLI + owner authorization).
- Real browser end-to-end walkthrough.
- Real AI model inference run in this pass (tests use fakes/mocks).
- Open policies: audio retention, phone hashing, individual staff login, real SMS provider,
  production authentication, Hello Sarkar integration.
