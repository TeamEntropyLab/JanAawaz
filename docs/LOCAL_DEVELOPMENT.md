# Local Development Setup Guide

This guide provides step-by-step instructions for setting up and running the entire JanAawaz platform locally on Windows 11.

**Estimated setup time:** 30–45 minutes (longer if downloading ML models for the first time).

## Prerequisites

Before you start, ensure you have the following installed on your system:

- **Git** (for cloning and version control)
- **Python 3.10 or later** (required for the AI worker backend)
- **Node.js 20 or later** (required for the Next.js frontend)
- **npm** (comes with Node.js)

Verify your installations by running in PowerShell or Command Prompt:

```powershell
git --version
python --version
node --version
npm --version
```

## Project Architecture Overview

JanAawaz consists of three separate services that communicate with each other:

```
┌─────────────────────────────────────────────────────────────┐
│                     FRONTEND (Next.js)                       │
│                   http://localhost:3000                      │
│  - Citizen complaint submission (voice + location)            │
│  - Officer dashboard for managing complaints                 │
│  - Complaint tracking by Research ID                         │
└─────────────┬──────────────────────────┬────────────────────┘
              │                          │
              │ API requests via proxy   │ API requests via proxy
              │ (server-side forwarding) │ (server-side forwarding)
              │                          │
┌─────────────▼──────────────────────────▼────────────────────┐
│          BACKEND (FastAPI + AI Worker)                       │
│              http://localhost:8000                           │
│  - Speech-to-text (Nepali-English code-mixed)               │
│  - Embedding generation (multilingual similarity)            │
│  - Duplicate detection and merging                           │
│  - Complaint storage and retrieval                           │
│  - Translation to English (background process)               │
│  - Officer authentication and queue management               │
└─────────────┬──────────────────────────────────────────────┘
              │
              │ Database reads/writes
              │
┌─────────────▼──────────────────────────────────────────────┐
│          DATABASE (Supabase)                                 │
│  - Complaints and complaint groups (merged issues)           │
│  - Citizens and staff accounts                               │
│  - Keyword definitions (categories and severity)             │
│  - Processing status and audit logs                          │
└──────────────────────────────────────────────────────────────┘
```

**Key architectural points:**

- The **Frontend** (Next.js) runs in your browser and proxies all API requests through its server-side layer. This keeps the backend URL and API key private.
- The **Backend** (FastAPI) handles all business logic, AI model inference, and database operations. It runs on `localhost:8000` by default.
- The **Database** (Supabase) stores all persistent data. It can be a remote hosted instance or configured locally (optional).
- All three services run independently on your local machine. You start them separately in different terminal windows.

---

## Step 1: Clone the Repository

Open PowerShell or Command Prompt and navigate to where you want to store the project:

```powershell
cd C:\Users\YourUsername\Documents
git clone https://github.com/TeamEntropyLab/JanAawaz.git
cd JanAawaz
```

Verify the structure:

```powershell
ls
```

You should see:

```
Backend/
Frontend/
ai-worker/
docs/
FORMULAS.md
README.md
```

---

## Step 2: Set Up the Backend (AI Worker)

The backend is in the `ai-worker/` directory. It's a FastAPI application that runs the AI models locally.

### 2.1: Create and Activate a Python Virtual Environment

Navigate to the ai-worker directory:

```powershell
cd ai-worker
```

Create a Python virtual environment:

```powershell
python -m venv .venv
```

Activate it:

```powershell
# On Windows (PowerShell)
.venv\Scripts\Activate.ps1

# If you get an execution policy error, run:
# Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

You should see `(.venv)` in your terminal prompt, indicating the virtual environment is active.

### 2.2: Install Python Dependencies

Install the required Python packages:

```powershell
pip install -r requirements.txt
```

**What this installs:**

- `fastapi` — web framework
- `uvicorn` — ASGI server to run FastAPI
- `torch` — deep learning framework (CPU by default; GPU support is automatic if available)
- `transformers` — huggingface models (speech-to-text, translation, embeddings)
- `sentence-transformers` — multilingual embedding model
- `python-dotenv` — environment variable loading
- Other supporting libraries

**Expected output:** Pip installs ~600+ MB of dependencies. This may take 2–5 minutes depending on your internet connection.

### 2.3: Configure Environment Variables

Copy the example environment file:

```powershell
copy .env.example .env
```

Open `.env` in a text editor and configure the values. Here's what each variable does:

**Required for basic operation:**

```env
# Supabase database credentials. Leave both empty to use in-memory storage (data is lost on restart).
SUPABASE_URL=
SUPABASE_SECRET_KEY=

# Secret key to protect the API. Generated automatically on first run if left empty.
AI_WORKER_API_KEY=

# Officer console passcode. Generated automatically on first run if left empty.
OFFICER_PASSCODE=

# Mock authentication mode: use the demo OTP code (111111) for testing.
OTP_MODE=mock
DEMO_OTP=111111

# CORS origins (domains that can access the API). For local development, use localhost:3000.
CORS_ORIGINS=http://localhost:3000
```

**Optional for development (defaults are fine):**

```env
# ML model names from Hugging Face Hub
ASR_MODEL=DOAIxILPRL-KU/nepalienglish-codemix-model-small
TRANSLATE_MODEL=facebook/nllb-200-distilled-600M
EMBED_MODEL=sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2

# CPU or GPU device. "auto" detects automatically.
DEVICE=auto

# Offline mode: set to "true" if you have no internet (requires models to be pre-cached).
OFFLINE_MODE=false

# Duplicate detection thresholds (see FORMULAS.md)
CLUSTER_RADIUS_M=200
SIMILARITY_THRESHOLD=0.72
CROWD_STEP=0.15
CROWD_MULTIPLIER_CAP=2.0
URGENT_SEVERITY=8
DELAY_DAYS=7
```

### 2.4: (Optional) Download ML Models

ML models are downloaded automatically on first run. However, you can pre-download them to avoid delays:

```powershell
# From inside ai-worker/ with .venv activated
python scripts/download_models.py
```

**Models downloaded (1.3 GB total):**

- **Speech-to-Text (650 MB):** DOAIxILPRL-KU/nepalienglish-codemix-model-small
- **Translation (1.3 GB):** facebook/nllb-200-distilled-600M
- **Embeddings (350 MB):** sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2

**First Run Timing:**

On first run (without pre-download), models download automatically:
- **First HTTP request:** Takes 1–2 minutes while models download
- **Subsequent requests:** Use cached models (~5–30 seconds for inference)
- **Disk space needed:** ~2–3 GB in `~/.cache/huggingface/`

**Pre-downloading to avoid delays:**

```powershell
python scripts/download_models.py
```

This saves models to cache so they don't download on first use. Skip this step if you have limited bandwidth.

**Using a gated model (requires Hugging Face token):**

If you want to use a gated model, set `HF_TOKEN` in `.env`:

```env
HF_TOKEN=hf_YourTokenHere
```

Get your token from https://huggingface.co/settings/tokens

### 2.5: Start the Backend

With the virtual environment activated and in the `ai-worker/` directory:

```powershell
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

**Expected output:**

```
INFO:     Uvicorn running on http://127.0.0.1:8000
INFO:     Application startup complete
```

The `--reload` flag enables auto-restart on code changes (useful for development).

**Verify it's running:**

Open a new PowerShell window and test the health endpoint:

```powershell
curl http://localhost:8000/health | ConvertFrom-Json
```

Expected response:

```json
{
  "status": "ok",
  "asr_model": "DOAIxILPRL-KU/nepalienglish-codemix-model-small",
  "offline_mode": false,
  "database": "memory"
}
```

**Important notes:**

- Keep this terminal window open while developing. The backend must be running for the frontend and tests to work.
- If models are loading for the first time, you'll see messages like `speech model ready`, `embedding model ready`, and `translation model ready`. This can take 1–2 minutes on first run.
- If you see warnings about empty environment variables (e.g., "OFFICER_PASSCODE is not set"), that's normal—temporary values are generated automatically.
- If the port 8000 is already in use, you can change it: `uvicorn main:app --port 8001`

---

## Step 3: Set Up the Database (Supabase) — Optional

The backend can work in two modes:

1. **Memory mode** (default): Data is kept in RAM and lost on restart. **Fully functional for testing.** ✅
2. **Supabase mode**: Data is persisted in a database. Use this for real development or if you need data to survive restarts.

**Choose based on your needs:**
- **Quick local testing?** → Skip this step (memory mode works fine)
- **Need persistent data?** → Follow Option B below
- **Want to try without signup?** → Skip this step

### Option A: Memory Mode (Quick Start) ✅ RECOMMENDED FOR FIRST-TIME SETUP

Leave `SUPABASE_URL` and `SUPABASE_SECRET_KEY` empty in `ai-worker/.env`. The backend will use in-memory storage automatically.

**Features that work in memory mode:**
- ✅ All complaint submission and tracking
- ✅ Duplicate detection and merging
- ✅ Officer dashboard and queue management
- ✅ Keyword management
- ✅ OTP authentication (mock mode)
- ✅ All 27 unit tests
- ✅ Background translation and processing

**Limitation:**
- ❌ Data is lost when you restart the backend

**This is perfectly fine for development and testing.** No external signup required.

### Option B: Set Up Supabase (For Persistent Data)

#### 3.1: Create a Supabase Project

1. Go to https://supabase.com and sign up (free).
2. Create a new project. Choose your region and set a password.
3. Wait for the project to be provisioned (2–5 minutes).

#### 3.2: Get Your Credentials

In the Supabase dashboard:

1. Go to **Settings** → **API**.
2. Copy the **Project URL** and **Service Role Key** (not the anon key).
3. Add them to `ai-worker/.env`:

```env
SUPABASE_URL=https://your-project-url.supabase.co
SUPABASE_SECRET_KEY=your-service-role-key
```

#### 3.3: Run Database Migrations

The database schema is defined in `Backend/supabase/migrations/`.

If you have the Supabase CLI installed:

```powershell
# From the project root (JanAawaz/)
npm install -g supabase
supabase login
supabase link --project-ref your-project-ref
supabase db push
```

If you don't have the CLI, the backend will attempt to create tables on first run if they don't exist. However, using the CLI is safer for schema management.

#### 3.4: Verify the Connection

Restart the backend and check the health endpoint:

```powershell
curl http://localhost:8000/health | ConvertFrom-Json
```

The `database` field should now show `supabase` instead of `memory`.

---

## Step 4: Set Up the Frontend

The frontend is a Next.js application in the `Frontend/` directory.

### 4.1: Install Node Dependencies

Navigate to the frontend directory:

```powershell
cd ..\Frontend
npm install
```

**Expected output:** This installs Next.js, React, and other dependencies. It takes 1–3 minutes.

### 4.2: Configure Environment Variables

Copy the example environment file:

```powershell
copy .env.example .env.local
```

Open `.env.local` and configure:

```env
# Backend API URL (server-side only; the browser never sees this).
# If your backend is on a different computer, use that IP address instead.
API_BASE_URL=http://localhost:8000

# API key (must match AI_WORKER_API_KEY in ai-worker/.env).
AI_WORKER_API_KEY=

# Optional: custom map tile server. Defaults to OpenStreetMap public tiles.
NEXT_PUBLIC_TILE_URL=
```

**Important:** The `AI_WORKER_API_KEY` must exactly match the value in `ai-worker/.env`. If the backend generated a temporary key (you can see it in the backend startup logs), copy that value here.

### 4.3: Start the Frontend

With the backend running, start the frontend:

```powershell
npm run dev
```

**Expected output:**

```
▲ Next.js 15.5.7
  - Local:        http://localhost:3000
  - Environments: .env.local
✓ Ready in 1.5s
```

Open your browser and go to **http://localhost:3000**.

---

## Step 5: Verify Everything Is Running

### 5.1: Test Citizen Complaint Submission

1. Open http://localhost:3000 in your browser.
2. Click **Submit a Complaint** (or tap the microphone icon).
3. Enter a **10-digit Nepali phone number** starting with 98, 97, or 96 (e.g., `9841234567`).
4. Use the **demo OTP code: `111111`** to sign in.
5. Record a short complaint or type text in Nepali or English.
6. Place a pin on the map (it will default to Kathmandu).
7. Submit the complaint.
8. You should receive a **Research ID** (e.g., `JA-ABC123`).

### 5.2: Test Officer Dashboard

1. Go to http://localhost:3000/officer.
2. Enter the **officer passcode**. If you didn't set one in `.env`, the backend printed a temporary passcode to its console logs on startup.
3. You should see the officer dashboard with a queue of complaints.
4. Click on any complaint to see details, merge duplicates, or change the status.

### 5.3: Verify All Services Are Communicating

If you see errors:

**"Cannot reach the backend"**
- Ensure the backend is running: check `http://localhost:8000/health` in your browser.
- Verify `API_BASE_URL` in `Frontend/.env.local` is correct.
- Check that `AI_WORKER_API_KEY` in both files matches.

**"Speech model is not available"**
- The speech-to-text model is still loading (first run only). Wait 1–2 minutes and try again.
- Or, run `python scripts/download_models.py` in the ai-worker directory to pre-download models.

**"Cannot create a complaint"**
- Ensure you placed a pin on the map (location is required).
- Ensure the pin is inside Nepal (the map enforces this).
- Ensure your complaint text is between 2 and 5000 characters.

---

## Step 6: Run Tests

### 6.1: Backend Unit Tests

The backend has unit tests that require no external services or ML models. Run them from the `ai-worker/` directory:

```powershell
# From ai-worker/ with .venv activated
python -m unittest discover tests
```

**Expected output:**

```
Ran 20 tests in 0.023s
OK
```

These tests cover:

- Haversine distance calculations
- Cosine similarity for embeddings
- Keyword classification
- Merge rules and priority scoring
- Nepal boundary detection

### 6.2: Frontend Type Checking

```powershell
# From Frontend/
npm run typecheck
```

This runs TypeScript in check-only mode (no compilation). It catches type errors but doesn't generate output files.

### 6.3: Frontend Build

To test a production build locally:

```powershell
# From Frontend/
npm run build
npm run start
```

This runs the production-optimized build on `http://localhost:3000`.

---

## Step 7: Useful Development Commands

### Backend (from `ai-worker/` with `.venv` activated)

```powershell
# Start with auto-reload
uvicorn main:app --reload

# Start without auto-reload
uvicorn main:app

# Run all unit tests
python -m unittest discover tests

# Run a specific test
python -m unittest tests.test_service.Math.test_haversine_one_degree_of_latitude

# Download ML models
python scripts/download_models.py

# Start the backend and tunnel (requires cloudflared; see TUNNEL.md)
python start_tunnel.py
```

### Frontend (from `Frontend/`)

```powershell
# Development server with hot reload
npm run dev

# Type checking
npm run typecheck

# Production build
npm run build

# Serve production build locally
npm run start
```

### Database (from project root)

```powershell
# Connect to Supabase CLI (requires installation)
supabase login

# Link to your Supabase project
supabase link --project-ref your-project-ref

# Push local migrations to the database
supabase db push

# Create a new migration
supabase migration new migration_name
```

---

## Troubleshooting

### "Port 8000 is already in use"

Another process is using port 8000. Either:

1. Stop the other process, or
2. Use a different port: `uvicorn main:app --port 8001`, then update `API_BASE_URL` in `Frontend/.env.local`.

### "ModuleNotFoundError: No module named 'torch'"

The virtual environment is not activated. Run:

```powershell
# From ai-worker/
.venv\Scripts\Activate.ps1
```

### "Speech model failed to load" or "Cannot download model from Hugging Face"

This usually means:

1. No internet connection, or
2. The Hugging Face Hub is temporarily down, or
3. You need an `HF_TOKEN` for a gated model (set it in `.env`).

Pre-download models using `python scripts/download_models.py` to avoid this.

### "The database is not available"

If using Supabase:

1. Verify your `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `ai-worker/.env` are correct.
2. Check that your Supabase project is running (go to https://supabase.com/dashboard).
3. Ensure database migrations have been run: `supabase db push`.

If using memory mode, ignore this error—it's expected behavior.

### Frontend shows "API request failed" or "Invalid API key"

1. Verify that `AI_WORKER_API_KEY` in `Frontend/.env.local` matches `AI_WORKER_API_KEY` in `ai-worker/.env`.
2. Restart the frontend: `npm run dev`.
3. Check the backend logs for detailed error messages.

### "TypeError: Cannot set property X of undefined"

This usually means the backend schema changed but the frontend cache is stale. Clear the Next.js cache:

```powershell
# From Frontend/
rm -r .next
npm run dev
```

---

## Development Workflow

Here's a typical development session:

1. **Terminal 1:** Start the backend
   ```powershell
   cd ai-worker
   .venv\Scripts\Activate.ps1
   uvicorn main:app --reload
   ```

2. **Terminal 2:** Start the frontend
   ```powershell
   cd Frontend
   npm run dev
   ```

3. **Terminal 3 (optional):** Run tests
   ```powershell
   cd ai-worker
   .venv\Scripts\Activate.ps1
   python -m unittest discover tests
   ```

4. Open http://localhost:3000 in your browser.

5. Make code changes. The frontend hot-reloads, and the backend auto-restarts (if `--reload` is used).

6. Run tests after making changes.

---

## Next Steps

- **Read the architecture details:** See `FORMULAS.md` for the mathematical models behind duplicate detection, priority scoring, and complaint merging.
- **Understand the AI pipeline:** Read `ai-worker/README.md` for details on the speech-to-text, embedding, and translation models.
- **Explore the frontend:** Read `Frontend/readme.md` for design system details and accessibility notes.
- **Set up remote deployment:** See [`TUNNEL.md`](../TUNNEL.md) for instructions on sharing your local backend with teammates via Cloudflare Tunnel.
- **Configure real SMS authentication:** See `ai-worker/main.py` for the OTP implementation (currently in mock mode for testing).

---

## Support

If you encounter issues not covered in this guide:

1. Check the terminal output for detailed error messages.
2. Review the README files in each directory (`ai-worker/README.md`, `Frontend/readme.md`, `Backend/supabase/README.md`).
3. Run the backend unit tests to ensure the core logic is working: `python -m unittest discover tests`.
4. Check that all three services (backend, frontend, database) are running and can communicate.

Good luck, and happy coding!
