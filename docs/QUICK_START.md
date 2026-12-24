# Quick Reference Card

One-page reference for starting JanAawaz locally.

## Prerequisites

```bash
git --version          # Git for cloning
python --version       # Python 3.10+
node --version         # Node.js 20+
npm --version          # Comes with Node
```

## Clone & Setup (30 minutes)

### Terminal 1: Backend
```bash
cd JanAawaz/ai-worker
python -m venv .venv

# Windows (PowerShell)
.venv\Scripts\Activate.ps1

# macOS/Linux
source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env
# Edit .env if needed (defaults work for local testing)

uvicorn main:app --reload
# Wait for: "Application startup complete"
# Check health: curl http://localhost:8000/health
```

### Terminal 2: Frontend
```bash
cd JanAawaz/Frontend
npm install
copy .env.example .env.local
# Edit .env.local if needed (defaults work for local testing)

npm run dev
# Open http://localhost:3000
```

## Test Login

**Citizen:**
- Phone: `9841234567` (any 10-digit number starting with 98, 97, or 96)
- OTP code: `111111` (mock mode)

**Officer:**
- Passcode: Check backend startup logs (auto-generated if not in `.env`)
- Dashboard: http://localhost:3000/officer

## Verify Everything Works

```bash
# Backend health check (Terminal 3)
curl http://localhost:8000/health

# Frontend type check
cd Frontend
npm run typecheck

# Backend unit tests
cd ai-worker
python -m unittest discover tests
```

## Common Issues

| Issue | Fix |
|-------|-----|
| "Port 8000 already in use" | `uvicorn main:app --port 8001` |
| ModuleNotFoundError | Activate venv: `.venv\Scripts\Activate.ps1` |
| "Cannot reach backend" | Verify `.env.local` has correct `API_BASE_URL` |
| "Speech model not available" | Wait 1–2 min (loads on first run) or run `python scripts/download_models.py` |

## For Persistence (Optional)

Add Supabase:
```bash
npm install -g supabase
supabase login
supabase link --project-ref your-project-ref
supabase db push
```

Then update `ai-worker/.env`:
```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=your-service-role-key
```

## Documentation

- **Full setup guide:** `docs/LOCAL_DEVELOPMENT.md`
- **Backend details:** `ai-worker/README.md`
- **API endpoints:** `docs/API_REFERENCE.md`
- **Environment vars:** `docs/ENVIRONMENT_VARIABLES.md`
- **Database schema:** `Backend/supabase/README.md`
- **Math & formulas:** `FORMULAS.md`

## Useful Commands

```bash
# Backend
uvicorn main:app --reload           # Dev with auto-reload
python -m unittest discover tests   # Run tests
python scripts/download_models.py   # Pre-download AI models

# Frontend
npm run dev                          # Dev server
npm run typecheck                    # Type checking
npm run build                        # Production build

# Database
supabase db push                     # Apply migrations
supabase migration new migration_name # Create new migration
```

## Service Ports & Endpoints

| Service | URL | Purpose |
|---------|-----|---------|
| Frontend | http://localhost:3000 | Citizen UI & Officer Dashboard |
| Backend | http://localhost:8000 | FastAPI API |
| Backend Docs | http://localhost:8000/docs | Interactive API (Swagger) |
| Backend ReDoc | http://localhost:8000/redoc | Alternative API docs (ReDoc) |

## Architecture in 30 Seconds

```
Browser (http://localhost:3000)
         ↓ (via proxy)
Backend (http://localhost:8000)
         ↓
Database (Supabase or memory)

+ Citizen: Submit voice complaint → Transcription → Duplicate check → Submit
+ Officer: View queue → Merge complaints → Update status → Edit keywords
+ AI: Speech-to-text, Embeddings, Translation (all local)
```

---

**Need help?** See `docs/LOCAL_DEVELOPMENT.md` → Troubleshooting section

**Ready to code?** Read `ai-worker/README.md` and `docs/API_REFERENCE.md`
