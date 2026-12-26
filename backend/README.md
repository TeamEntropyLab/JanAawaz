# JanAawaz backend

Single FastAPI service that is both the HTTP backend and the in-process AI worker. It owns
Supabase access, local models (ASR, embeddings, translation), duplicate candidates, and all
business rules.

See [`../DEPLOYMENT.md`](../DEPLOYMENT.md) for the complete setup, deployment, and operations
guide, and [`../docs/API_REFERENCE.md`](../docs/API_REFERENCE.md) for every route.

## Run locally

```bash
cd backend
python -m venv .venv
# activate: Windows .venv\Scripts\activate  |  macOS/Linux source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # Windows: copy .env.example .env
# edit .env: set AI_WORKER_API_KEY, OFFICER_PASSCODE, PHONE_HASH_PEPPER, OTP_MODE=mock
uvicorn main:app --host 127.0.0.1 --port 8000
```

Run exactly **one** Uvicorn worker. Login sessions are stored in memory and lost on restart.
Leave `SUPABASE_URL` and `SUPABASE_SECRET_KEY` both empty for in-memory mode (data and stored
audio are lost on restart). Health check: `GET /health` (no API key needed).

Public tunnel: `python start_tunnel.py` (needs `cloudflared`; see section 13 in [`../DEPLOYMENT.md`](../DEPLOYMENT.md)).

## Layout

| Path | Purpose |
|---|---|
| `main.py` | FastAPI routes, fail-closed API key check, background retry thread |
| `service.py` | Business rules: OTP, sessions, candidates, merges/undo, queue, stats, retries |
| `store.py` | `MemoryStore` (tests/local fallback) and `SupabaseStore` (REST/RPC/Storage) |
| `config.py` | Environment configuration (`backend/.env`) |
| `core/` | Deterministic text classification, scoring, phone/text cleanup, Nepal geometry |
| `services/` | Lazy-loaded local models: ASR, embeddings, translation |
| `data/categories.json` | Seed urgency keywords |
| `scripts/download_models.py` | Optional model pre-download |
| `supabase/` | Local Supabase config and migrations (not applied to hosted projects without owner approval) |
| `tests/` | Pure-Python unittest suite (no models or network) |

## Behaviour notes

- **OTP:** `OTP_MODE=mock` enables the fixed code `111111` for every valid Nepali number
  (`^9[678]\d{8}$`, normalised to `+977...`), with no prior send-OTP call and no expiry. This
  is a demo mechanism, not production authentication. `DEMO_OTP` was removed.
- **Duplicates:** `submit()` merges into the best cluster, flags the report for review, or keeps
  it as a new cluster (`FORMULAS.md`). Officers merge or dismiss flagged matches; unmerge and undo
  work on automatic merges too. Every move is written to `audit_logs`.
- **Audio and AI failures:** `POST /complaints/transcribe` validates size and stores the
  recording privately in the `complaint-audio` bucket before ASR. ASR failure returns `200`
  with `pending_processing: true` and `audio_key`. Audio-only complaints can be submitted and
  keep their Research ID while `processing_status` is `pending_processing`. The background
  thread and `POST /officer/reprocess` retry pending/failed work idempotently.
- **Public tracking:** `updated_at` is the latest `status_history.created_at`, never
  `complaints.updated_at`. Public responses exclude transcripts, phone numbers and audio paths.
- **Fail closed:** an empty `AI_WORKER_API_KEY` makes every route except `/health` return 503.
- **Officer demo login:** `POST /officer/demo-login` accepts any non-empty username for a
  temporary, read-only dashboard session. It is not authentication; the existing
  `POST /officer/login` passcode endpoint remains unchanged and write routes reject demo sessions.

## Tests

```bash
python -m unittest discover tests
```

The suite needs no model downloads, Supabase account, or network access. It uses
`MemoryStore` and a fake HTTP client for `SupabaseStore`.

## Configuration

See [`../docs/ENVIRONMENT_VARIABLES.md`](../docs/ENVIRONMENT_VARIABLES.md) for every variable.
`backend/config.py` loads `backend/.env` only. Variable defaults for models fall back when the
value is empty. Do not commit `.env`.
