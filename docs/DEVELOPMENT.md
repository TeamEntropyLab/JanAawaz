# Development Guide

This guide covers everything you need to set up and run JanAawaz locally for development and testing. For production deployment and architecture details, see [`DEPLOYMENT.md`](DEPLOYMENT.md).

## Quick Start (10 minutes)

Want to get running quickly? Follow these minimal steps for a memory-only setup:

### Backend Setup
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env    # Windows: copy .env.example .env
# Set at minimum: AI_WORKER_API_KEY=dev-key-change-me, OTP_MODE=mock
uvicorn main:app --host 127.0.0.1 --port 8000
```

### Frontend Setup
```bash
cd Frontend
npm install
cp .env.example .env.local   # Windows: copy .env.example .env.local
# Set: API_BASE_URL=http://localhost:8000, AI_WORKER_API_KEY=dev-key-change-me
npm run dev
```

Open `http://localhost:3000`. Use any valid Nepali number (10 digits starting with 96, 97, or 98) and OTP `111111`.

## Full Development Setup

### Prerequisites

- **Python 3.10+** (3.11 tested)
- **Node.js 20+** and npm
- **Git**
- **Optional:** Supabase project, `cloudflared`, Supabase CLI, Hugging Face token

### System Architecture

```text
Next.js (Frontend/)  ->  /api/proxy  ->  FastAPI (backend/)  ->  Supabase or memory
                                              |
                                       local AI models (ASR, embeddings, translation)
```

- `Frontend/` is the Next.js 15 app. It proxies API calls server-side with `API_BASE_URL` and `AI_WORKER_API_KEY`.
- `backend/` is the FastAPI backend and AI worker. Run one Uvicorn worker (sessions are in memory).
- Supabase is optional for local testing. Without it, `MemoryStore` keeps data and audio in RAM and loses them on restart.

### Backend Setup

1. **Create and activate virtual environment:**
   ```bash
   cd backend
   python -m venv .venv
   # Windows PowerShell: .venv\Scripts\Activate.ps1
   # Windows Git Bash:   source .venv/Scripts/activate
   # macOS/Linux:        source .venv/bin/activate
   ```

2. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

3. **Configure environment:**
   ```bash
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

   Leave `SUPABASE_URL` and `SUPABASE_SECRET_KEY` both empty for memory mode. If `AI_WORKER_API_KEY` is empty, all routes except `/health` fail closed.

4. **Optional model pre-download:**
   ```bash
   python scripts/download_models.py
   ```

5. **Start the backend:**
   ```bash
   uvicorn main:app --host 127.0.0.1 --port 8000
   ```

6. **Health check:**
   ```bash
   curl http://localhost:8000/health
   ```

### Supabase Setup (Optional for Persistence)

Migrations are in `backend/supabase/migrations/`. Preserve their filenames. With the Supabase CLI installed and a linked project:

```bash
cd backend/supabase
supabase db push --dry-run   # inspect first
```

Applying to a hosted project requires owner authorization. Seed configuration is disabled; no `seed.sql` is needed. The bucket `complaint-audio` is created as a private bucket.

### Frontend Setup

1. **Install dependencies:**
   ```bash
   cd Frontend
   npm install
   ```

2. **Configure environment:**
   ```bash
   cp .env.example .env.local
   ```

   `Frontend/.env.local`:
   ```env
   API_BASE_URL=http://localhost:8000
   AI_WORKER_API_KEY=dev-key-change-me   # must match backend AI_WORKER_API_KEY
   NEXT_PUBLIC_TILE_URL=
   ```

3. **Start development server:**
   ```bash
   npm run dev
   ```

Open `http://localhost:3000`. The officer console is at `http://localhost:3000/officer`; enter
any non-empty username for the temporary, read-only hackathon demo. This is not real officer
authentication. The backend's existing passcode endpoint remains separate.

## Testing the Complete Flow

1. **Citizen sign-in:** Enter any valid Nepali mobile number (`98...`, `97...`, `96...`, 10 digits).
2. **OTP verification:** Enter the development OTP `111111`. No prior send-OTP call is required in mock mode. `111111` is a demo mechanism, not production authentication.
3. **Submit complaint:** Record or type a complaint, choose a location inside Nepal, review duplicate candidates, submit.
4. **Save Research ID:** Keep the Research ID (`JA-XXXXXX`) that appears after submission.
5. **Officer demo:** Open officer console and enter any non-empty username to view the queue,
   processing state, and duplicate candidates. The demo session is read-only and cannot confirm
   candidates or change statuses.
6. **Track progress:** Use the Research ID to track progress. Public activity time comes from status history, not internal AI row updates.

## Testing & Verification

### Backend Tests
```bash
cd backend && python -m unittest discover tests
```

The test suite uses `MemoryStore` and a fake HTTP client for `SupabaseStore`. It needs no model downloads, Supabase account, or network access.

### Frontend Checks
```bash
cd Frontend && npm run typecheck && npm run build
```

## Troubleshooting

| Problem | Solution |
|---|---|
| `Invalid or missing X-API-Key` | Make `AI_WORKER_API_KEY` match on backend and frontend; restart both. |
| `The service API key is not configured` | Set `AI_WORKER_API_KEY` in `backend/.env`. |
| `SMS sign-in is not set up yet` | Set `OTP_MODE=mock` in `backend/.env`. |
| `The database is not available` | Check Supabase URL/key, project status, migrations. Or leave both Supabase values empty for memory mode. |
| `Speech model is not available` | Model still loading/failed. Complaints can still be saved; retries happen in background or via officer "Retry pending AI work". |
| `Cannot find module 'leaflet'` | Run `npm install` in `Frontend/`. |
| Quick tunnel URL changed | Update `API_BASE_URL` in `Frontend/.env.local` and restart Next.js. |

## Key System Behavior

- **OTP Authentication:** In `OTP_MODE=mock`, the fixed code `111111` works for every valid Nepali number (`^9[678]\d{8}$`, normalised to `+977...`), with no prior send-OTP call and no expiry. This is a demo mechanism, not production authentication.
- **Duplicate Handling:** Auto-merge at high scores, officer review in the gray zone, undo always. See `FORMULAS.md`.
- **Audio Processing:** Audio is stored privately before transcription. Complaints survive AI failures and are retried in the background or with the officer "Retry pending AI work" button.
- **Public Tracking:** Activity time uses `status_history.created_at`, never `complaints.updated_at`. Internal AI processing doesn't affect public "last updated" time.
- **Fail Safe:** An empty `AI_WORKER_API_KEY` makes every route except `/health` return 503 (service not configured).

## Next Steps

- For detailed API documentation, see [`API_REFERENCE.md`](API_REFERENCE.md)
- For environment variable details, see [`ENVIRONMENT_VARIABLES.md`](ENVIRONMENT_VARIABLES.md)
- For production deployment, see [`DEPLOYMENT.md`](DEPLOYMENT.md)
- For technical formulas, see [`FORMULAS.md`](FORMULAS.md)