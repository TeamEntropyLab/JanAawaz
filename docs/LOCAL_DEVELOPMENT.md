# Local Development Guide

For the full deployment guide see [`DEPLOYMENT.md`](../DEPLOYMENT.md).

## Prerequisites

- Python 3.10+ (3.11 tested)
- Node.js 20+ and npm
- Git
- Optional: Supabase project, `cloudflared`, Supabase CLI, Hugging Face token

## Services

```text
Next.js (Frontend/)  ->  /api/proxy  ->  FastAPI (backend/)  ->  Supabase or memory
                                              |
                                       local AI models (ASR, embeddings, translation)
```

- `Frontend/` is the Next.js 15 app. It proxies API calls server-side with `API_BASE_URL`
  and `AI_WORKER_API_KEY`.
- `backend/` is the FastAPI backend and AI worker. Run one Uvicorn worker (sessions are in
  memory).
- Supabase is optional for local testing. Without it, `MemoryStore` keeps data and audio in RAM
  and loses them on restart.

## Backend setup

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Windows Git Bash:   source .venv/Scripts/activate
# macOS/Linux:        source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env        # Windows: copy .env.example .env
```

Edit `backend/.env`:

```env
AI_WORKER_API_KEY=dev-key-change-me
OFFICER_PASSCODE=change-me
PHONE_HASH_PEPPER=change-me
OTP_MODE=mock
CORS_ORIGINS=http://localhost:3000
# Optional, for persistence:
SUPABASE_URL=
SUPABASE_SECRET_KEY=
```

Leave `SUPABASE_URL` and `SUPABASE_SECRET_KEY` both empty for memory mode. If
`AI_WORKER_API_KEY` is empty, all routes except `/health` fail closed.

Optional model pre-download (online first run):

```bash
python scripts/download_models.py
```

Start the backend:

```bash
uvicorn main:app --host 127.0.0.1 --port 8000
```

Health check: `curl http://localhost:8000/health`.

## Supabase (optional)

Migrations are in `backend/supabase/migrations/`. Preserve their filenames. With the Supabase
CLI installed and a linked project:

```bash
cd backend/supabase
supabase db push --dry-run   # inspect first
```

Applying to a hosted project requires owner authorization. Seed configuration is disabled; no
`seed.sql` is needed. The bucket `complaint-audio` is created as a private bucket.

## Frontend setup

```bash
cd Frontend
npm install
cp .env.example .env.local
```

`Frontend/.env.local`:

```env
API_BASE_URL=http://localhost:8000
AI_WORKER_API_KEY=dev-key-change-me   # must match backend AI_WORKER_API_KEY
NEXT_PUBLIC_TILE_URL=
```

Start:

```bash
npm run dev
```

Open `http://localhost:3000`. Officer console: `http://localhost:3000/officer`.

## Try the flow

1. Enter any valid Nepali mobile number (`98...`, `97...`, `96...`, 10 digits).
2. Enter the development OTP `111111`. No prior send-OTP call is required in mock mode.
   `111111` is not production authentication.
3. Record or type a complaint, choose a location inside Nepal, review candidates, submit.
4. Keep the Research ID (`JA-XXXXXX`).
5. In the officer console, review the queue, processing state, and duplicate candidates.
   Confirm or reject candidates; update status.
6. Track the Research ID. Public activity time comes from status history, not internal AI row
   updates.

## Tests

```bash
cd backend && python -m unittest discover tests
cd Frontend && npm run typecheck && npm run build
```

Backend tests use memory storage and mocked Supabase HTTP. They need no models and do not
modify hosted data.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Invalid or missing X-API-Key` | Make `AI_WORKER_API_KEY` match on backend and frontend; restart both. |
| `The service API key is not configured` | Set `AI_WORKER_API_KEY` in `backend/.env`. |
| `SMS sign-in is not set up yet` | Set `OTP_MODE=mock` in `backend/.env`. |
| `The database is not available` | Check Supabase URL/key, project status, migrations. Or leave both Supabase values empty for memory mode. |
| `Speech model is not available` | Model still loading/failed. Complaints can still be saved; retries happen in background or via officer "Retry pending AI work". |
| `Cannot find module 'leaflet'` | Run `npm install` in `Frontend/`. |
| Quick tunnel URL changed | Update `API_BASE_URL` in `Frontend/.env.local` and restart Next.js. |

See `DEPLOYMENT.md` for model loading, tunnel, security limitations, and unresolved policies
(audio retention, raw phone storage, staff accounts, SMS provider).
