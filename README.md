# JanAawaz (जनआवाज)

**From Citizen Voice to Government Action.**

JanAawaz is a voice-first grievance reporting and processing platform. It is built for
Hack-A-Week 2027, E-Governance, by Team Entropy Lab. It complements Nepal's Hello Sarkar
grievance system; it is **not** officially integrated with government infrastructure and
does not replace Hello Sarkar.

## What it does

Citizens report a local problem by voice in Nepali or mixed Nepali-English, set a location,
and receive a Research ID (`JA-XXXXXX`) to track progress. Officers review an organised queue,
see AI processing state, review duplicate candidates, confirm or reject merges, update
status, and manage urgency keywords.

## Architecture (actual, as implemented)

| Part | Technology | Where |
|---|---|---|
| Frontend | Next.js 15, React 19, TypeScript | `Frontend/` |
| Backend + AI worker | Python, FastAPI, local models | `backend/` |
| Database + storage | Supabase PostgreSQL + REST/RPC + private Storage bucket | hosted (or memory mode) |
| ASR | Local Whisper model via Transformers | backend process |
| Embeddings | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | backend process |
| Translation | `facebook/nllb-200-distilled-600M` (CC-BY-NC 4.0, non-commercial) | backend process |
| Public backend access | Cloudflare Tunnel | `backend/start_tunnel.py` |

The AI models run inside the FastAPI backend process. There is no separate model server.
The frontend calls a same-origin Next.js proxy (`/api/proxy/...`), which forwards to the
backend using server-only `API_BASE_URL` and `AI_WORKER_API_KEY`.

Run **one** Uvicorn worker. Login sessions are stored in process memory and are lost on restart.

## Key behaviour

- **OTP login:** in mock mode (`OTP_MODE=mock`) the fixed code `111111` works for every valid
  Nepali mobile number (`^9[678]\d{8}$`, normalised to `+977...`) with no prior send-OTP call.
  It never expires. `111111` is a development/demo mechanism, **not production authentication**.
  Any other `OTP_MODE` returns 503 because no SMS provider is implemented.
- **Duplicates:** AI only suggests candidates. It never auto-merges. Citizen same/different
  answers are signals for officers. Only an authenticated officer can confirm a merge; an
  officer can reject a candidate and undo a confirmed merge. Each report keeps its own
  Research ID and original transcript.
- **Resilient AI processing:** the recording is stored in the private `complaint-audio` bucket
  before transcription. A complaint is saved even when AI is unavailable and gets
  `processing_status` `pending_processing` or `failed`. Background retry and
  `POST /officer/reprocess` retry pending/failed work idempotently. Complaints stay visible
  in the officer queue at every processing state.
- **Public tracking:** activity time comes from the latest `status_history.created_at`, not
  from `complaints.updated_at`. Internal translation, keyword rescoring and AI processing do
  not change the public "last updated" time.
- **Queue visibility:** no category filter hides pending/failed reports.
- **Complaint photos:** citizens may add up to 3 optional JPEG, PNG or WebP photos. FastAPI
  validates and re-encodes each image, strips EXIF/GPS metadata, and stores it in the private
  `complaint-photos` Supabase bucket. Public tracking and public APIs expose no photo metadata.
  Officer dashboards show photo counts and authenticated thumbnails; merge/unmerge/undo preserve
  the photos on their original reports, and deleting an officer duplicate deletes that
  duplicate's photos.

## Repository layout

```text
JanAawaz/
├── backend/                     # Consolidated FastAPI backend + AI worker
│   ├── main.py                  # FastAPI app and routes
│   ├── config.py                # Loads backend/.env
│   ├── service.py               # Business rules, auth, candidates, retries
│   ├── store.py                 # MemoryStore and SupabaseStore (+ private audio storage)
│   ├── schemas.py
│   ├── start_tunnel.py          # Worker + Cloudflare quick tunnel
│   ├── core/                    # classifier, scorer, geo, normalize
│   ├── services/                # asr_svc, embed_svc, translate_svc
│   ├── data/categories.json
│   ├── scripts/download_models.py
│   ├── tests/                   # unit tests (no models needed)
│   ├── supabase/
│   │   ├── config.jsonc
│   │   ├── README.md
│   │   └── migrations/
│   │       ├── 20261224000000_init.sql
│   │       ├── 20261224000100_staff_roles.sql
│   │       ├── 20261224000200_ai_worker.sql
│   │       └── 20261224000300_duplicate_review.sql
│   ├── requirements.txt
│   └── .env.example
├── Frontend/                    # Next.js application
├── docs/                        # Setup, API, environment reference
├── Agents/                      # Development guidance and change log
├── DEPLOYMENT.md                # Full deployment and operations guide
├── FORMULAS.md                  # Matching, priority and statistics formulas
├── TUNNEL.md                    # Cloudflare Tunnel guide
└── PREFLIGHT_AUDIT.md           # Historical audit (see IMPLEMENTATION_STATUS.md)
```

`Backend/` and `ai-worker/` were the previous separate directories. They were consolidated
into `backend/` and retired after verification.

## Quick start

**Backend** (terminal 1):

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env               # Windows (cp on macOS/Linux)
# Set AI_WORKER_API_KEY, OFFICER_PASSCODE, PHONE_HASH_PEPPER, OTP_MODE=mock
uvicorn main:app --host 127.0.0.1 --port 8000
```

**Frontend** (terminal 2):

```bash
cd Frontend
npm install
copy .env.example .env.local
# API_BASE_URL=http://localhost:8000, AI_WORKER_API_KEY=<same as backend>
npm run dev
```

Open `http://localhost:3000`. Use any valid Nepali mobile number and OTP `111111`.
Officer demo: `http://localhost:3000/officer`; enter any non-empty username. This temporary
hackathon login is read-only and is not real officer authentication. The backend's existing
`POST /officer/login` passcode authentication remains available to real officer clients.

See [DEPLOYMENT.md](DEPLOYMENT.md) for the full guide, including Supabase, models,
Cloudflare Tunnel, and troubleshooting.

## Tests

```bash
cd backend && python -m unittest discover tests
cd Frontend && npm run typecheck && npm run build
```

The backend tests use `MemoryStore` and a mocked Supabase HTTP client. They do not contact a
hosted Supabase project and do not need ML models.

## Documentation

- [DEPLOYMENT.md](DEPLOYMENT.md) — architecture, setup, operations, limitations
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) — local setup and development guide
- [docs/API_REFERENCE.md](docs/API_REFERENCE.md) — endpoints
- [docs/ENVIRONMENT_VARIABLES.md](docs/ENVIRONMENT_VARIABLES.md) — configuration
- [docs/FORMULAS.md](docs/FORMULAS.md) — candidate matching, priority and public statistics
- [backend/supabase/README.md](backend/supabase/README.md) — schema and storage
- [AGENTS.md](AGENTS.md) — development rules and change log

- [docs/API_REFERENCE.md](docs/API_REFERENCE.md) for complete API documentation
- [docs/ENVIRONMENT_VARIABLES.md](docs/ENVIRONMENT_VARIABLES.md) for all environment variables
- [docs/FORMULAS.md](docs/FORMULAS.md) for matching, priority and statistics formulas

- TUNNEL.md content is now incorporated into DEPLOYMENT.md (section 13)
- docs/LOCAL_DEVELOPMENT.md content is now in docs/DEVELOPMENT.md
- Agents/Agents.md has been consolidated into root AGENTS.md

## Unresolved decisions (documented, not silently decided)

| Decision | Current state |
|---|---|
| Audio retention period | Audio is stored durably in the private bucket. No automatic deletion is implemented and indefinite retention is not guaranteed. Policy is open. |
| Phone storage vs hashing | `citizens.phone` stores raw phone numbers for the MVP. Public APIs never return them. Privacy implications are documented. |
| Individual staff accounts | The demo UI accepts a display username and grants read-only access only. The existing backend officer login still uses `OFFICER_PASSCODE`; per-staff login is not implemented. |
| Supabase seed data | Disabled in `backend/supabase/config.jsonc`; no `seed.sql` is required. Keywords are seeded by the backend. |
| Real SMS provider | Not implemented. |
| Production authentication | Not production-ready. |
| Hello Sarkar integration | No real government integration exists. |

## Team

Team Entropy Lab — Suyog Pandey, Bikash Pandeya, Purab Pradhan.
