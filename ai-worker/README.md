# AI Worker Backend

This is the FastAPI backend for JanAawaz. It runs the AI models locally and handles all business logic for complaint processing, duplicate detection, and priority scoring.

**Key responsibilities:**

- Speech-to-text transcription (Nepali-English code-mixed audio)
- Text embedding generation (multilingual similarity scoring)
- Nepali-to-English translation (background process)
- Duplicate detection using semantic similarity and geographic proximity
- Complaint priority scoring and queue management
- Officer authentication and dashboard data
- Citizen OTP authentication
- Database read/write operations via Supabase

## Architecture

The backend consists of several layers:

```
API Layer (main.py)
  ├─ /auth/* — OTP sign-in and verification
  ├─ /complaints/* — Complaint submission, tracking, retrieval
  ├─ /officer/* — Officer dashboard, queue, merging, status updates
  └─ /officer/keywords/* — Keyword management

Business Logic Layer (service.py)
  ├─ Duplicate detection and merging rules
  ├─ Priority scoring (severity × crowd multiplier)
  ├─ Complaint state transitions
  └─ Officer passcode authentication

AI Services Layer (services/)
  ├─ asr_svc.py — Speech-to-text transcription
  ├─ embed_svc.py — Multilingual semantic embeddings
  └─ translate_svc.py — Nepali-to-English translation

Core Algorithms (core/)
  ├─ classifier.py — Keyword-based category and severity classification
  ├─ scorer.py — Duplicate matching, priority scoring, sorting
  ├─ geo.py — Haversine distance, Nepal boundary detection
  └─ normalize.py — Text normalization

Data Layer (store.py)
  ├─ SupabaseStore — Persistent storage (production)
  └─ MemoryStore — Ephemeral in-memory storage (development/testing)
```

## Setup

### Python Version

**Minimum:** Python 3.10  
**Tested on:** Python 3.11, 3.12

Verify your Python version:

```bash
python --version
```

### Virtual Environment

Create an isolated Python environment:

```bash
# From ai-worker/
python -m venv .venv
```

Activate it:

```bash
# Windows (PowerShell)
.venv\Scripts\Activate.ps1

# Windows (Command Prompt)
.venv\Scripts\activate.bat

# macOS / Linux
source .venv/bin/activate
```

You should see `(.venv)` in your terminal prompt. All subsequent Python commands assume the venv is activated.

### Install Dependencies

```bash
pip install -r requirements.txt
```

**Key dependencies:**

| Package | Version | Purpose |
|---------|---------|---------|
| `fastapi` | ≥0.110,<1 | Web framework |
| `uvicorn[standard]` | ≥0.29 | ASGI server |
| `pydantic` | ≥2.6,<3 | Request validation |
| `torch` | ≥2.2 | Deep learning (CPU/GPU) |
| `transformers` | ≥5,<6 | Hugging Face model loading |
| `sentence-transformers` | ≥3.0 | Multilingual embeddings |
| `python-dotenv` | ≥1.0 | Environment variable loading |
| `av` | <19 | Audio decoding (MP4, WebM, OGG) |
| `httpx` | ≥0.27 | HTTP client |
| `numpy` | — | Numerical computing |
| `sentencepiece` | — | Tokenization |
| `protobuf` | — | Protocol buffers |

**Installation time:** 2–5 minutes (longer on first run due to PyTorch).

## Configuration

### Environment Variables

Copy the example file and edit it:

```bash
cp .env.example .env
```

**Core Configuration (19 environment variables):**

```env
# ═══════════════════════════════════════════════════════════════════
# DATABASE (Supabase). Leave both empty for in-memory storage only.
# ═══════════════════════════════════════════════════════════════════

SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=your-secret-key-here

# ═══════════════════════════════════════════════════════════════════
# AUTHENTICATION
# ═══════════════════════════════════════════════════════════════════

# API key (X-API-Key header). Leave empty to auto-generate.
AI_WORKER_API_KEY=

# Officer console passcode. Leave empty to auto-generate.
OFFICER_PASSCODE=

# Pepper for phone number hashing (for salting). Leave empty to auto-generate.
PHONE_HASH_PEPPER=

# OTP authentication mode: "mock" (for development) or any other value (requires SMS provider setup).
OTP_MODE=mock

# Demo OTP code for testing (only valid when OTP_MODE=mock).
DEMO_OTP=111111

# ═══════════════════════════════════════════════════════════════════
# CORS
# ═══════════════════════════════════════════════════════════════════

# Comma-separated list of origins allowed to call the API.
CORS_ORIGINS=http://localhost:3000

# ═══════════════════════════════════════════════════════════════════
# AI MODELS (Hugging Face Hub paths)
# ═══════════════════════════════════════════════════════════════════

# Nepali-English code-mixed speech-to-text (fine-tuned Whisper small).
ASR_MODEL=DOAIxILPRL-KU/nepalienglish-codemix-model-small

# Nepali-to-English translation (NLLB-200 distilled, CC-BY-NC license).
TRANSLATE_MODEL=facebook/nllb-200-distilled-600M

# Multilingual semantic embeddings (MiniLM 384-dim).
EMBED_MODEL=sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2

# Hugging Face API token (required for gated models like the ASR model).
HF_TOKEN=

# Device to run models on: "auto" (auto-detect GPU), "cuda" (GPU), or "cpu".
DEVICE=auto

# Offline mode: set to "true" to prevent downloading models from the hub
# (requires models to be pre-cached in ~/.cache/huggingface).
OFFLINE_MODE=false

# ═══════════════════════════════════════════════════════════════════
# DUPLICATE DETECTION & PRIORITY SCORING (see FORMULAS.md)
# ═══════════════════════════════════════════════════════════════════

# Maximum distance (meters) for two complaints to be considered related.
CLUSTER_RADIUS_M=200

# Minimum cosine similarity (0–1) for two complaints to be considered related.
SIMILARITY_THRESHOLD=0.72

# Multiplier step for crowd effect: score increases by this per additional reporter.
CROWD_STEP=0.15

# Maximum crowd multiplier (1–2 typical).
CROWD_MULTIPLIER_CAP=2.0

# Severity threshold (1–10) above which complaints are marked urgent.
URGENT_SEVERITY=8

# Days after which an open complaint is considered "delayed" (for public stats).
DELAY_DAYS=7
```

### Supabase Setup

**Option 1: Remote Supabase (Recommended for Development)**

1. Sign up at https://supabase.com (free tier available).
2. Create a new project and choose your region.
3. Go to **Settings** → **API**.
4. Copy the **Project URL** and **Service Role Key**.
5. Add them to `.env`:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=your-service-role-key
```

6. Run database migrations:

```bash
# From the project root
npm install -g supabase
supabase login
supabase link --project-ref your-project-ref
supabase db push
```

The backend will create all necessary tables and RLS policies.

**Option 2: Memory-Only Storage (Quick Testing)**

Leave `SUPABASE_URL` and `SUPABASE_SECRET_KEY` empty. All data is kept in memory and lost on restart:

```env
SUPABASE_URL=
SUPABASE_SECRET_KEY=
```

The backend will warn you on startup but work fine.

## Running the Backend

### Development Mode (with Auto-Reload)

```bash
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

**Expected output:**

```
INFO:     Uvicorn running on http://127.0.0.1:8000
INFO:     Application startup complete
```

The `--reload` flag restarts the server whenever Python files change. Useful during development.

### Production Mode (without Auto-Reload)

```bash
uvicorn main:app --host 0.0.0.0 --port 8000
```

**Note:** Always run with `--host 127.0.0.1` in development to prevent external access. Use a proper reverse proxy (nginx, Caddy) in production.

### Health Check

Verify the backend is running:

```bash
curl http://localhost:8000/health
```

Expected response:

```json
{
  "status": "ok",
  "asr_model": "DOAIxILPRL-KU/nepalienglish-codemix-model-small",
  "offline_mode": false,
  "database": "supabase"
}
```

The `asr_model` field shows which speech-to-text model is loaded. The `database` field is either `supabase` (if configured) or `memory`.

## API Endpoints

All endpoints require the `X-API-Key` header (except `/health`). The key comes from `AI_WORKER_API_KEY` in `.env`.

### Public & Citizen Endpoints

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/auth/send-otp` | Send OTP code to phone (mock mode: instant) |
| `POST` | `/auth/verify-otp` | Verify OTP and get auth token |
| `POST` | `/complaints/transcribe` | Submit audio (raw bytes) and get transcript |
| `POST` | `/complaints/duplicates` | Get duplicate candidates for a draft complaint |
| `POST` | `/complaints` | Submit a final complaint |
| `GET` | `/complaints/mine` | List all my complaints |
| `GET` | `/complaints/track/{report_id}` | Track a complaint by Research ID (public) |
| `GET` | `/stats/public` | Public stats (total, resolved, delayed complaints) |

### Officer Endpoints

Require `Authorization: Bearer {token}` header from `/officer/login`.

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/officer/login` | Sign in with passcode |
| `GET` | `/officer/queue` | Get complaint queue |
| `POST` | `/officer/groups/{group_id}/status` | Update complaint status |
| `POST` | `/officer/groups/{group_id}/merge` | Merge two complaint groups |
| `POST` | `/officer/reports/{report_id}/unmerge` | Unmerge a report from its group |
| `POST` | `/officer/reports/{report_id}/undo` | Undo the last status change |
| `DELETE` | `/officer/reports/{report_id}` | Delete a duplicate report |
| `GET` | `/officer/keywords` | List all keywords (categories and severity) |
| `POST` | `/officer/keywords` | Add a new keyword |
| `PUT` | `/officer/keywords/{keyword_id}` | Update a keyword |
| `DELETE` | `/officer/keywords/{keyword_id}` | Delete a keyword |

For detailed endpoint documentation with request/response examples, see the interactive API docs at **http://localhost:8000/docs** (Swagger UI) or **http://localhost:8000/redoc** (ReDoc).

## Complaint Lifecycle

1. **Citizen submits audio** → Speech-to-text transcription → Text is classified by category/severity.
2. **Duplicate detection runs** → System finds similar complaints within 200 m using semantic similarity.
3. **Citizen sees suggestions** → Can choose "same complaint," "different complaint," or submit new group.
4. **Complaint is stored** → Marked as "submitted" or "pending_processing" (if embedding failed).
5. **Background translation** → Nepali text translated to English (asynchronously).
6. **Officer reviews queue** → Officer sees complaints sorted by urgency and priority.
7. **Officer updates status** → Complaint moves through states: submitted → under_review → in_progress → resolved/rejected.
8. **History is tracked** → Each status change is recorded with timestamp and note.

## AI Models

### Speech-to-Text (ASR)

**Model:** `DOAIxILPRL-KU/nepalienglish-codemix-model-small`  
**Size:** ~650 MB  
**Task:** Transcribe Nepali-English code-mixed audio to text (what was spoken, not translated).

The model is fine-tuned Whisper small and handles:
- Pure Nepali speech
- Pure English speech  
- Mixed Nepali-English code-switching (common in Nepal)

**Loading:** ~30–60 seconds on first run (CPU). Cached afterward.

**Limitations:**
- Maximum audio length: 180 seconds (3 minutes)
- Requires 16 kHz mono audio
- May invent text if audio is very quiet (threshold: RMS < 0.003)

### Embedding (Semantic Similarity)

**Model:** `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`  
**Size:** ~350 MB  
**Output:** 384-dimensional vectors

Used to compare complaint text for similarity. The backend computes cosine similarity between embedding vectors.

**Loading:** ~20–30 seconds on first run. Cached afterward.

### Translation (Nepali → English)

**Model:** `facebook/nllb-200-distilled-600M`  
**Size:** ~1.3 GB  
**License:** CC-BY-NC 4.0 (non-commercial use only)

Translates Nepali transcripts to English for the officer console. Runs in the background (doesn't block the citizen).

**Loading:** ~1–2 minutes on first run. Cached afterward.

**Before production use:** Replace with a commercial model or negotiate licensing, as CC-BY-NC forbids commercial use.

## Background Tasks

The backend runs two background threads:

1. **Model Loading:** Loads all three models on startup. Logs when each is ready.
2. **Processing Queue:**
   - Reprocesses complaints with failed embeddings
   - Translates Nepali transcripts to English (non-blocking)
   - Runs every 2 seconds if idle, 60 seconds if an error occurs

These run in a daemon thread and exit when the main process exits.

## Testing

### Unit Tests

Run all tests (no external services or models needed):

```bash
python -m unittest discover tests
```

Expected output:

```
Ran 27 tests in 0.322s

OK
```

**What's tested (27 tests total):**

- **Math (4 tests):** Haversine distance, cosine similarity, crowd multiplier, Nepal boundary
- **Keywords (4 tests):** Classification, Devanagari word boundaries, urgency category priority, keyword rescoring
- **Merging (6 tests):** Merge rules, unmerge operations, citizen choice, manual merge/undo, keeping anchor reports
- **Ordering (2 tests):** Queue ordering by urgency/score/severity
- **Reports (3 tests):** Nepali/mixed language support, background translation, complaint creation
- **Duplicates (4 tests):** Duplicate detection, soft deletion, tracking, pending processing retries
- **Lifecycle (4 tests):** Status transitions, role-based access, embedding failures, error handling

### Run a Specific Test

```bash
python -m unittest tests.test_service.Math.test_haversine_one_degree_of_latitude
```

### Test File Structure

```
tests/
└── test_service.py (260 lines)
    ├── Math (4 tests)
    ├── Keywords (4 tests)
    ├── Merging (6 tests)
    ├── Ordering (2 tests)
    ├── Reports (3 tests)
    ├── Duplicates (4 tests)
    └── Lifecycle (4 tests)
```

## Supabase Integration

### Database Schema

**Tables:**

- `complaints` — All submitted complaints (fields: transcript, category, severity, status, etc.)
- `citizens` — Citizen records (fields: phone_hash, created_at)
- `staff` — Officer accounts (future; not yet implemented)
- `status_history` — Audit log of all status changes
- `keyword_audit` — Track keyword changes (officer console)
- `urgency_keywords` — Officer-editable keyword list (categories and severity)
- `deleted_complaints` — Soft-delete records for merged duplicates

### RLS Policies

Row-Level Security (RLS) is **enabled** with **no policies** currently defined. This means:

- **Service role key (backend):** Full access (read/write)
- **Anon key (browser):** No access (enforced)

This is intentional. The frontend never talks to Supabase directly—only through the backend.

### Running Migrations

Migrations are in `Backend/supabase/migrations/`.

```bash
# From the project root
supabase db push
```

To create a new migration:

```bash
supabase migration new migration_name
```

**Important:** Never edit applied migrations. Create new ones instead.

## Troubleshooting

### "Speech model failed to load: OutOfMemoryError"

Your machine doesn't have enough RAM. Options:

1. Use a smaller model (edit `ASR_MODEL` in `.env`)
2. Run on a machine with more RAM
3. Use a speech API (but requires changing the code)

### "Cannot download model from Hugging Face"

Possible causes:

1. No internet connection
2. Hugging Face Hub is temporarily down
3. Need an API token for a gated model (set `HF_TOKEN` in `.env`)

**Fix:**

```bash
python scripts/download_models.py
```

This pre-downloads all models to `~/.cache/huggingface/`, then set `OFFLINE_MODE=true` in `.env`.

### "The database is not available" (503 error)

If using Supabase:

1. Check that `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are set correctly in `.env`
2. Verify your Supabase project is running (https://supabase.com/dashboard)
3. Run migrations: `supabase db push`

If using memory mode, ignore this error—it's expected.

### "Port 8000 already in use"

Another process is listening on port 8000.

**Fix:**

```bash
# Use a different port
uvicorn main:app --port 8001
```

Then update `API_BASE_URL` in `Frontend/.env.local` to `http://localhost:8001`.

### "ModuleNotFoundError: No module named 'X'"

The virtual environment is not activated. Run:

```bash
# Windows
.venv\Scripts\Activate.ps1

# macOS/Linux
source .venv/bin/activate
```

## Development Tips

### Hot Reload

Use `--reload` to auto-restart on code changes:

```bash
uvicorn main:app --reload
```

### Debug Logging

Enable detailed logging:

```bash
# Set log level
LOGLEVEL=DEBUG uvicorn main:app --log-level debug
```

### Test a Single Endpoint

```bash
# Send a test request (requires API key)
curl -X POST http://localhost:8000/auth/send-otp \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-api-key" \
  -d '{"phone": "+9779841234567"}'
```

### Interactive API Docs

Open **http://localhost:8000/docs** in your browser to test endpoints directly (Swagger UI).

## SMS OTP Integration Point

**Current state:** OTP authentication is in mock mode (uses demo code `111111` for testing).

**To integrate real SMS:**

1. **Provider choice:** Twilio, AWS SNS, Firebase, or similar
2. **Integration point:** `service.py:50-56` in the `send_otp()` method
3. **Current code:**

```python
# ai-worker/service.py:50-56
def send_otp(self, phone: str):
    if not (phone.startswith("+9779") and len(phone) == 14 and phone[1:].isdigit()):
        raise ServiceError(422, "Enter a 10-digit Nepali mobile number.")
    if config.OTP_MODE != "mock":
        raise ServiceError(503, "SMS sign-in is not set up yet.")
    # MOCK: send a random code through an SMS provider here instead of DEMO_OTP.
    self._otps[phone] = {"code": config.DEMO_OTP, "expires": self.now() + timedelta(minutes=5), "tries": 0}
```

**To implement real SMS:**

Replace the mock code (after the `config.OTP_MODE != "mock"` check) with actual SMS provider calls:

```python
# Example with Twilio:
from twilio.rest import Client

client = Client(account_sid, auth_token)
otp_code = secrets.randbelow(1_000_000)  # Random 6-digit code
client.messages.create(
    body=f"Your JanAawaz verification code is: {otp_code}",
    from_=your_twilio_number,
    to=phone
)
self._otps[phone] = {
    "code": str(otp_code).zfill(6),
    "expires": self.now() + timedelta(minutes=5),
    "tries": 0
}
```

**Tests still work in mock mode:** Set `config.OTP_MODE = "mock"` in `tests/test_service.py` (line 16).

**Before production:** 
- Choose SMS provider
- Add provider credentials to `.env`
- Update `send_otp()` implementation
- Remove OTP_MODE check or change it to verify provider is configured
- Test with real phone numbers



## Code Structure

```
ai-worker/
├── main.py              # FastAPI app, routes, middleware
├── service.py           # Business logic (complaints, merging, scoring)
├── store.py             # Data access layer (Supabase / memory)
├── schemas.py           # Pydantic request/response models
├── config.py            # Environment variable configuration
├── start_tunnel.py      # Cloudflare Tunnel setup
│
├── core/                # Algorithms (no web framework)
│   ├── classifier.py    # Keyword classification
│   ├── scorer.py        # Duplicate matching, priority scoring
│   ├── geo.py           # Haversine, Nepal boundary
│   └── normalize.py     # Text cleaning
│
├── services/            # AI model inference
│   ├── asr_svc.py       # Speech-to-text
│   ├── embed_svc.py     # Embedding generation
│   └── translate_svc.py # Translation
│
├── tests/
│   └── test_service.py  # Unit tests
│
├── data/
│   └── categories.json  # Keyword definitions
│
├── scripts/
│   └── download_models.py  # Pre-download ML models
│
├── requirements.txt     # Python dependencies
├── .env.example         # Configuration template
└── README.md            # This file
```

## Questions & Support

For issues or questions:

1. Check the `docs/LOCAL_DEVELOPMENT.md` guide in the project root.
2. Review the test cases in `tests/test_service.py` for examples.
3. Run `python -m unittest discover tests` to verify core logic is working.
4. Check terminal output for detailed error messages (enable `--log-level debug` if needed).
5. Read `FORMULAS.md` in the project root to understand the math behind duplicate detection and scoring.
