# JanAawaz Deployment Guide

This guide describes the system that actually exists in this repository. Where a policy is
undecided it is marked as open. Do not treat this MVP as production-ready.

## 1. System architecture

```text
Browser
  |  same-origin requests to /api/proxy/...
  v
Frontend host (Next.js 15)
  |  server-side proxy: API_BASE_URL + AI_WORKER_API_KEY (never sent to the browser)
  v
Cloudflare Tunnel (quick tunnel URL)
  v
AI/backend host (one Python/FastAPI process)
  |-- local ASR model (Whisper)
  |-- local embedding model (MiniLM, 384 dims)
  |-- local translation model (NLLB-200)
  |-- Cloudflare cloudflared quick tunnel
  v
Hosted Supabase (PostgreSQL + REST/RPC + private Storage bucket "complaint-audio")
```

- The backend is also the AI worker. There is no separate remote model service.
- Run **one** Uvicorn worker. Citizen and officer sessions are kept in process memory.
- Frontend and backend can run on different machines. The frontend calls the backend through
  its server-side API proxy route `Frontend/src/app/api/proxy/[...path]/route.ts`.

## 2. Prerequisites

- Python 3.10+ (3.11 tested)
- Node.js 20+ and npm
- Git
- Cloudflare `cloudflared` (only for tunnel access)
- Supabase CLI (optional; needed to apply migrations from the command line)
- Hugging Face account/token if the gated ASR model is not already cached
- A Supabase project (optional: without Supabase the backend uses in-memory storage)

## 3. Repository setup

```bash
git clone https://github.com/TeamEntropyLab/JanAawaz.git
cd JanAawaz
git branch --show-current     # expected working branch: Refactor/backend
```

Main directories: `backend/`, `Frontend/`, `docs/`, `Agents/`. `Backend/` and `ai-worker/`
are retired legacy copies.

## 4. Python environment setup

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Windows Git Bash:   source .venv/Scripts/activate
# macOS/Linux:        source .venv/bin/activate
python --version
```

## 5. Backend dependency installation

```bash
# from backend/ with the virtual environment active
pip install -r requirements.txt
```

`requirements.txt` includes FastAPI, Uvicorn, Pydantic, Torch, Transformers,
sentence-transformers, sentencepiece, protobuf, numpy, av and httpx. Installation is large
(several hundred MB). `httpx` is also used by the Supabase REST/storage client.

## 6. Environment configuration

```bash
# from backend/
cp .env.example .env     # Windows: copy .env.example .env
```

Backend variables (see `.env.example`; the backend loads `backend/.env` next to `config.py`):

| Variable | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Hosted Supabase REST + storage. Leave both empty for memory mode. Secret key is server-side only. |
| `AI_WORKER_API_KEY` | Required for every route except `/health`. If empty, the backend fails closed with 503. |
| `OFFICER_PASSCODE` | Shared officer console passcode (MVP). |
| `PHONE_HASH_PEPPER` | Pepper for the in-memory citizen fallback hash. |
| `OTP_MODE` | Must be `mock` to enable the fixed development OTP `111111`. Other values return 503. |
| `HF_TOKEN` | Hugging Face token for the gated ASR model. |
| `ASR_MODEL`, `TRANSLATE_MODEL`, `EMBED_MODEL` | Model identifiers; defaults are applied when empty. |
| `DEVICE` | `auto`, `cpu`, or `cuda`. |
| `OFFLINE_MODE` | `true` forbids model downloads (requires pre-cached models). |
| `CORS_ORIGINS` | Comma-separated browser origins (only matters when the browser calls the backend directly). |
| `CLUSTER_RADIUS_M`, `SIMILARITY_THRESHOLD`, `CROWD_STEP`, `CROWD_MULTIPLIER_CAP`, `URGENT_SEVERITY`, `DELAY_DAYS` | Candidate matching and priority values (see `FORMULAS.md`). |

`PORT` is read by `backend/start_tunnel.py` (default `8000`).

Generate secrets:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Never commit `.env` or `.env.local`. `backend/.gitignore` ignores them.

## 7. Supabase project configuration

1. Create a Supabase project.
2. Copy the Project URL and a server-side secret/service-role key into `SUPABASE_URL` and
   `SUPABASE_SECRET_KEY` in `backend/.env`. Never put the secret key in `Frontend/` or in a
   `NEXT_PUBLIC_*` variable.
3. Keep `backend/supabase/config.jsonc` seed disabled; there is no `seed.sql`.

Supabase CLI configuration lives in `backend/supabase/`. The local project id is `Backend`
(historical name), PostgreSQL major version is 17. Verify the hosted Postgres major version
before running local Supabase commands.

## 8. Database migration inspection and deployment procedure

Migrations (preserve filenames and timestamps):

```text
backend/supabase/migrations/
├── 20261224000000_init.sql
├── 20261224000100_staff_roles.sql
├── 20261224000200_ai_worker.sql
└── 20261224000300_duplicate_review.sql
```

What they add, in order:

1. `init.sql` — `citizens`, `complaints`, `status_history`, `duplicate_candidates`,
   triggers (immutable `original_transcript`, status history, `updated_at`), RLS with no
   policies (service_role only), private `complaint-audio` bucket.
2. `staff_roles.sql` — `staff` table, manager urgency fields, `set_complaint_status` RPC.
3. `ai_worker.sql` — grouping/classification/embedding columns, `deleted_complaints`,
   `urgency_keywords`, `keyword_audit`, `ja_save_reports`, `ja_delete_duplicate`.
4. `duplicate_review.sql` — additive: `duplicate_candidates.similarity_score`,
   `complaints.previous_link`, updated `ja_save_reports` (edited/original transcript and
   undo link), and candidate RPCs (`ja_save_duplicate_candidates`, `ja_candidates`,
   `ja_decide_candidate`, `ja_reset_confirmed_candidates`).

Local verification (never against production data):

```bash
cd backend/supabase
supabase db push --dry-run      # inspect what would be applied
```

Applying migrations to a hosted Supabase project changes shared state and requires explicit
owner authorization. The application code and tests in this repository were verified against
a mocked Supabase REST/storage client; the hosted project was not modified.

## 9. Storage configuration

- Bucket `complaint-audio` is created as **private** by the init migration. Service-role
  access only; no public bucket policy is defined.
- `POST /complaints/transcribe` validates size (15 MB default; max 180 seconds decoded),
  uploads the recording to the private bucket under `audio/<random>.<ext>`, and returns an
  authenticated `audio_key`.
- `backend/store.py` stores the key in `complaints.audio_path`. Public tracking never returns
  it. The officer queue returns only a boolean `has_audio`.
- In-memory mode keeps audio bytes in RAM and loses them on restart.
- **Retention policy is unresolved.** No automatic deletion is implemented. Do not describe
  audio as kept forever.

## 10. AI model downloading

Models are downloaded by Hugging Face libraries on first use. To pre-download while online:

```bash
# from backend/ with venv active
python scripts/download_models.py
```

Models:

| Role | Default | Notes |
|---|---|---|
| ASR | `DOAIxILPRL-KU/nepalienglish-codemix-model-small` | Gated; accept conditions and set `HF_TOKEN`. |
| Embeddings | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | 384 dimensions, used for candidate discovery. |
| Translation | `facebook/nllb-200-distilled-600M` | CC-BY-NC 4.0, non-commercial use only. |

Cache location is the standard Hugging Face cache (`~/.cache/huggingface` on Linux/macOS,
`%USERPROFILE%\.cache\huggingface` on Windows). Disk use is roughly 2–3 GB.

## 11. Offline model operation

After models are cached, set `OFFLINE_MODE=true` in `backend/.env`. The services pass
`local_files_only=True` and stop contacting Hugging Face. If a model is not cached and offline
mode is on, model loading fails and AI work is marked `failed`; complaints are still saved.

## 12. FastAPI startup

```bash
# from backend/ with venv active
uvicorn main:app --host 127.0.0.1 --port 8000
```

Do **not** use multiple workers. `--reload` is for local development only.

Health check (no API key needed):

```bash
curl http://localhost:8000/health
```

It returns status, ASR model id, offline flag, and `database` (`memory` or `supabase`).
`/docs` is available for inspection; all API routes require `X-API-Key`.

## 13. Cloudflare Tunnel startup

Install `cloudflared` (see `TUNNEL.md`), configure `backend/.env`, then:

```bash
# from backend/ with venv active
python start_tunnel.py
```

The script fills missing `AI_WORKER_API_KEY`, `PHONE_HASH_PEPPER`, `OFFICER_PASSCODE`, starts
one Uvicorn worker on `127.0.0.1:${PORT}` (default 8000), and starts a Cloudflare quick tunnel
to that port. The tunnel exposes FastAPI — not a separate model service.

Quick-tunnel URLs change on every restart. Send the new `API_BASE_URL` and API key to the
frontend operator, update the frontend server environment, and restart the frontend server.

## 14. Frontend environment configuration

```bash
cd Frontend
cp .env.example .env.local
```

`Frontend/.env.local` (server-side only, never committed):

```env
API_BASE_URL=http://localhost:8000
AI_WORKER_API_KEY=<must equal backend AI_WORKER_API_KEY>
NEXT_PUBLIC_TILE_URL=
```

- `API_BASE_URL` and `AI_WORKER_API_KEY` are read only by the Next.js server/proxy route.
- `NEXT_PUBLIC_TILE_URL` is public map-tile configuration.
- Do not introduce `NEXT_PUBLIC_API_BASE_URL`.

## 15. Frontend startup

```bash
# from Frontend/
npm install
npm run dev            # development
# or
npm run build && npm run start   # production build
```

## 16. Complete startup order

1. Ensure Supabase project/migrations/storage are ready (or use memory mode).
2. Start the backend (or `python start_tunnel.py` to also open the tunnel).
3. Confirm `GET /health` reports the expected database mode.
4. Put the current tunnel/local URL and the matching API key in `Frontend/.env.local` (or the
   frontend host environment).
5. Start/restart the Next.js frontend.
6. Open the citizen page and the officer console; confirm the backend API key matches.

## 17. Authentication requirements

- Every route except `/health` requires `X-API-Key: <AI_WORKER_API_KEY>`. The frontend proxy
  adds it server-side. If `AI_WORKER_API_KEY` is empty the backend fails closed (503).
- Citizen login (`POST /auth/verify-otp`) accepts the fixed code `111111` only when
  `OTP_MODE=mock`. Multiple valid numbers work without a prior send-OTP call.
- Officer login uses `OFFICER_PASSCODE` and returns an officer session token (12-hour expiry,
  rate-limited after repeated failures). This is a shared passcode, not individual staff login.
- Phone validation: `^9[678]\d{8}$`; inputs may be local, `977...`, or `+977...` and are
  normalised to `+9779XXXXXXXXX`.

## 18. Testing the deployment

```bash
# backend unit tests (memory + mocked Supabase; no models, no hosted calls)
cd backend && python -m unittest discover tests

# frontend checks
cd Frontend && npm run typecheck && npm run build

# health
curl http://localhost:8000/health
```

Manual flow to check after deployment: phone sign-in with `111111` → record a complaint →
confirm a Research ID appears (also when transcription is pending) → track it → officer signs
in → sees the report with processing state and candidate suggestions → confirms/rejects/undoes
a merge → updates status → citizen tracking shows the new status history time.

Automated tests do not replace a browser walkthrough. A browser walkthrough was not performed
in this consolidation pass.

## 19. Finding and diagnosing logs

- Backend: Uvicorn request/error logs in the terminal running `uvicorn`/`start_tunnel.py`.
  Startup logs show model readiness and warnings for missing passcode/API key.
- Frontend: Next.js dev server terminal and browser console; server-side proxy failures return
  JSON `detail` values (`503` not configured, `502` backend unreachable).
- Supabase: project logs in the Supabase dashboard (API, Postgres, Storage).

## 20. Common errors and solutions

| Symptom | Cause / fix |
|---|---|
| `401 Invalid or missing X-API-Key` | `AI_WORKER_API_KEY` in frontend and backend do not match, or frontend not restarted. |
| `503 The service API key is not configured` | `AI_WORKER_API_KEY` is empty in `backend/.env`; set it and restart. |
| `503 The database is not available` | Supabase URL/key wrong, project down, migrations missing, or network failure. |
| `503 SMS sign-in is not set up yet` | `OTP_MODE` is not `mock`; set `OTP_MODE=mock` for the demo. |
| `422 Enter a 10-digit Nepali mobile number` | Number does not match `^9[678]\d{8}$` after normalisation. |
| `The complaint service is not configured` | `API_BASE_URL` missing in frontend environment. |
| `The complaint service is not reachable` | Backend/tunnel down or URL stale (quick tunnel restarts change URL). |
| `422 Not a readable recording` / `Recording is too long` | Unsupported/corrupt audio or over 180 seconds; recording is already stored but rejected by decode. |
| `413 Recording is too large` | Audio exceeds `MAX_AUDIO_BYTES` (15 MB). |
| `409 That issue changed` | Queue is stale; refresh. |

## 21. Model loading failures

- Check internet access or cache; set `HF_TOKEN` for the gated ASR model.
- Run `python scripts/download_models.py` while online, then optionally `OFFLINE_MODE=true`.
- A failed model load is logged; complaints still submit and are retried by the background
  worker or `POST /officer/reprocess` (officer auth). `processing_status` stays `failed` until
  retry succeeds.
- Ensure enough disk/RAM for Torch and the models.

## 22. Supabase connection failures

- Verify `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `backend/.env`; both or neither must be set.
- Startup exits with "Database not ready" if the REST API cannot be reached or tables are missing.
- Apply migrations in order; verify the hosted REST/RPC functions exist.
- Both new `sb_secret_...` and legacy service-role JWT keys are supported by `store.py`.
- In memory mode there is no persistence; data and stored audio disappear on restart.

## 23. Cloudflare Tunnel failures

- `cloudflared` not installed → install and verify `cloudflared --version`.
- Port already in use → stop the other process or set `PORT`.
- Worker did not start in 2 minutes → read the Python error printed above.
- URL changes on restart → update frontend `API_BASE_URL` and restart frontend.
- Keep the tunnel terminal open; Ctrl+C stops both worker and tunnel.

## 24. API-key mismatch

The Next.js proxy injects `X-API-Key` from `AI_WORKER_API_KEY`. Both sides must hold the same
value. After editing either environment file, restart the affected server. The browser never
sees this key.

## 25. Retry behaviour

- Background worker loops: `reprocess_pending()` then `translate_pending()`.
- `reprocess_pending()` handles `pending_processing` and `failed` reports, transcribing stored
  audio when a transcript is missing, embedding, classifying and saving candidate rows.
- Retries are idempotent: already-processed reports are skipped, candidate rows are upserted
  by `(complaint_id, candidate_id)`, and completed work is not repeated.
- After a process restart, pending/failed rows are read again from the store (Supabase)
  because processing state is persisted. Memory mode loses everything on restart.
- `POST /officer/reprocess` triggers an immediate retry pass.

## 26. Session behaviour after backend restart

Sessions (citizen and officer tokens) are in memory. Restarting the backend signs everyone
out. The frontend clears citizen tokens on 401 and redirects to sign-in. Because sessions are
process-local, run one worker; running multiple workers will break sessions unpredictably.

## 27. Shutdown and restart procedures

- Stop backend/tunnel with Ctrl+C in their terminal (`start_tunnel.py` terminates its children).
- Stop Next.js with Ctrl+C. For production, use `npm run start` after `npm run build`.
- Memory-mode data is lost on backend stop. Supabase data and private audio persist.
- Sessions do not persist; users must sign in again.
- Background retries resume on backend start.

## 28. Security limitations

- `111111` OTP is a demo mechanism and is not authentication. No SMS gateway is implemented.
- Officer auth is a shared passcode; there is no per-staff account/audit identity. The `staff`
  table exists for future use; staff-row-based RPCs are not wired to login.
- `citizens.phone` stores raw phone numbers (MVP decision). Public APIs never return them;
  hashing/migration is not implemented.
- Phone numbers are used as the only citizen identity; OTP proves control of a number, not
  identity.
- Sessions are in memory and non-durable.
- Rate limiting exists only for officer login attempts (10 failures per 5 minutes in memory).
- Audio is private but retention/deletion policy is unresolved and no automatic deletion exists.
- CORS list defaults to `http://localhost:3000`; API key protection is the main guard for the
  tunneled backend.
- No official Hello Sarkar integration exists.

## 29. Production-readiness limitations

Not production-ready: mock OTP, shared officer passcode, in-memory sessions, raw phone storage,
unresolved audio retention, translation model is non-commercial (NLLB CC-BY-NC 4.0), no full
rate limiting/webhooks/pagination, and no browser/end-to-end automated suite. Supabase
migrations were not applied to a hosted project during this pass and require owner
authorization. The hosted Supabase connection was not verified because the Supabase CLI is not
installed in this environment.
