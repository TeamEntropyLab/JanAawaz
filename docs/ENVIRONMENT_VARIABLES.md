# Environment Variables Reference

This document lists all environment variables used in JanAawaz, organized by service.

## AI Worker (Backend)

**Location:** `ai-worker/.env`

**Total environment variables:** 19 core backend variables

### Database & Storage

| Variable | Required | Type | Purpose | Example |
|----------|----------|------|---------|---------|
| `SUPABASE_URL` | Optional | URL | Supabase project endpoint | `https://project.supabase.co` |
| `SUPABASE_SECRET_KEY` | Optional | Secret | Supabase service role key | *(hidden)* |

**Note:** Leave both empty to use in-memory storage (data is lost on restart).

### Authentication & Security

| Variable | Required | Type | Purpose | Example |
|----------|----------|------|---------|---------|
| `AI_WORKER_API_KEY` | Optional | Secret | API key for X-API-Key header | *(auto-generated if empty)* |
| `OFFICER_PASSCODE` | Optional | Secret | Officer console login passcode | *(auto-generated if empty)* |
| `PHONE_HASH_PEPPER` | Optional | Secret | Salt for hashing phone numbers | *(auto-generated if empty)* |
| `OTP_MODE` | Optional | Enum | Authentication mode: `mock` (demo) or other (requires SMS provider) | `mock` |
| `DEMO_OTP` | Optional | String | Demo OTP code (only valid when `OTP_MODE=mock`) | `111111` |

**Security note:** Auto-generated secrets appear in backend logs on first run. Copy them to `.env` to persist across restarts.

### CORS

| Variable | Required | Type | Purpose | Example |
|----------|----------|------|---------|---------|
| `CORS_ORIGINS` | Optional | CSV | Comma-separated origins allowed to call the API | `http://localhost:3000` |

**Example with multiple origins:**
```env
CORS_ORIGINS=http://localhost:3000,https://app.example.com,https://staging.example.com
```

### AI Models (Hugging Face Hub)

| Variable | Required | Type | Purpose | Example |
|----------|----------|------|---------|---------|
| `ASR_MODEL` | Optional | String | Speech-to-text model (Hugging Face path) | `DOAIxILPRL-KU/nepalienglish-codemix-model-small` |
| `TRANSLATE_MODEL` | Optional | String | Nepali-to-English translation model | `facebook/nllb-200-distilled-600M` |
| `EMBED_MODEL` | Optional | String | Multilingual embedding model | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` |
| `HF_TOKEN` | Optional | Secret | Hugging Face API token (for gated models) | *(hidden)* |
| `DEVICE` | Optional | Enum | Device for model inference: `auto`, `cpu`, or `cuda` | `auto` |
| `OFFLINE_MODE` | Optional | Boolean | Prevent downloading models from hub (requires pre-cached models) | `false` |

**Device selection:**
- `auto` — Auto-detect GPU if available, otherwise CPU
- `cpu` — Force CPU (slower but uses less RAM)
- `cuda` — Force GPU (faster if available, errors if not)

**Offline mode:**
- `false` (default) — Download models on first use
- `true` — Require models in `~/.cache/huggingface/` (useful on machines without internet)

### Duplicate Detection & Scoring

| Variable | Required | Type | Purpose | Example | Valid Range |
|----------|----------|------|---------|---------|-------------|
| `CLUSTER_RADIUS_M` | Optional | Float | Max distance (meters) for complaints to be related | `200` | 0–∞ |
| `SIMILARITY_THRESHOLD` | Optional | Float | Min cosine similarity (0–1) for semantic matching | `0.72` | 0.0–1.0 |
| `CROWD_STEP` | Optional | Float | Multiplier step per additional reporter | `0.15` | 0.0–1.0 |
| `CROWD_MULTIPLIER_CAP` | Optional | Float | Maximum crowd multiplier | `2.0` | 1.0–∞ |
| `URGENT_SEVERITY` | Optional | Integer | Severity threshold (1–10) above which complaints are urgent | `8` | 1–10 |
| `DELAY_DAYS` | Optional | Integer | Days after which open complaint is considered "delayed" | `7` | 1–365 |

**See `FORMULAS.md` in the project root for the math behind these values.**

### Server Configuration

| Variable | Required | Type | Purpose | Default |
|----------|----------|------|---------|---------|
| `HOST` | Optional | String | Server bind address | `127.0.0.1` |
| `PORT` | Optional | Integer | Server port | `8000` |

**Note:** These are typically set via uvicorn command-line flags, not `.env`:
```bash
uvicorn main:app --host 127.0.0.1 --port 8000
```

## Frontend (Next.js)

**Location:** `Frontend/.env.local`

**Note:** These are server-side only. The browser never sees backend credentials.

### Backend Connection

| Variable | Required | Type | Purpose | Example |
|----------|----------|------|---------|---------|
| `API_BASE_URL` | Required | URL | Backend FastAPI server URL | `http://localhost:8000` |
| `AI_WORKER_API_KEY` | Required | Secret | Must match `AI_WORKER_API_KEY` in `ai-worker/.env` | *(hidden)* |

**Important:** `API_BASE_URL` must be accessible from the Next.js server process, not the browser. For local development, use `localhost`. For remote backend, use the IP address or tunnel URL.

### Maps (Optional)

| Variable | Required | Type | Purpose | Example |
|----------|----------|------|---------|---------|
| `NEXT_PUBLIC_TILE_URL` | Optional | URL | Custom map tile server (defaults to OpenStreetMap public tiles) | `https://tiles.example.com/{z}/{x}/{y}.png` |

**Note:** `NEXT_PUBLIC_` prefix makes this variable available to the browser.

**Without this variable:** Location picker uses manual address fields instead of a map.

**With a custom tile URL:** Location picker shows an interactive map with your tiles.

## Database (Supabase)

**Location:** Supabase dashboard (not in `.env`)

### Project Credentials

Obtained from **Settings** → **API** in the Supabase dashboard:

| Credential | Used By | Purpose |
|-----------|---------|---------|
| **Project URL** | Backend | Endpoint for database API (`https://project.supabase.co`) |
| **Service Role Key** | Backend | Full database access (secret, never share) |
| **Anon Key** | *(Not used)* | Public read-only access (not used in JanAawaz) |

## Configuration by Environment

### Development (Local Machine)

```env
# ai-worker/.env
SUPABASE_URL=                    # Leave empty for memory mode
SUPABASE_SECRET_KEY=             # Leave empty for memory mode
AI_WORKER_API_KEY=               # Auto-generates if empty
OFFICER_PASSCODE=                # Auto-generates if empty
OTP_MODE=mock
DEMO_OTP=111111
CORS_ORIGINS=http://localhost:3000
DEVICE=auto
OFFLINE_MODE=false
```

```env
# Frontend/.env.local
API_BASE_URL=http://localhost:8000
AI_WORKER_API_KEY=               # Copy from backend startup logs
```

### Development with Supabase

```env
# ai-worker/.env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=your-service-role-key
AI_WORKER_API_KEY=your-secret-key
OFFICER_PASSCODE=your-passcode
OTP_MODE=mock
DEMO_OTP=111111
CORS_ORIGINS=http://localhost:3000
```

```env
# Frontend/.env.local
API_BASE_URL=http://localhost:8000
AI_WORKER_API_KEY=your-secret-key
```

### Staging (Shared Backend via Tunnel)

```env
# Frontend/.env.local
API_BASE_URL=https://xxxxxxxx.trycloudflare.com
AI_WORKER_API_KEY=shared-api-key
```

**Note:** Backend URL comes from Cloudflare Tunnel (see `ai-worker/start_tunnel.py`).

### Production

```env
# ai-worker/.env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=production-service-role-key
AI_WORKER_API_KEY=production-api-key
OFFICER_PASSCODE=production-passcode
OTP_MODE=sms  # Requires SMS provider configuration
CORS_ORIGINS=https://app.example.com,https://admin.example.com
DEVICE=cuda   # If running on GPU
OFFLINE_MODE=true  # Models pre-cached
```

```env
# Frontend/.env.local
API_BASE_URL=https://api.example.com
AI_WORKER_API_KEY=production-api-key
NEXT_PUBLIC_TILE_URL=https://tiles.example.com/{z}/{x}/{y}.png
```

## Validation & Defaults

### Type Coercion

The backend (`config.py`) coerces environment variables to the correct types:

```python
# Boolean strings: "1", "true", "yes" → True; anything else → False
OFFLINE_MODE = _bool("OFFLINE_MODE", False)

# Float values
CLUSTER_RADIUS_M = float(os.getenv("CLUSTER_RADIUS_M", "200"))

# CSV lists
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "...").split(",")]
```

### Validation Rules

**Phone numbers (OTP):**
- Must be 10 digits
- Must start with Nepali country code +977
- Format: `+9779xxxxxxxxx`

**Coordinates (Location):**
- Latitude: -90 to 90
- Longitude: -180 to 180
- Must be inside Nepal (enforced by `core/geo.py`)

**Severity (Keywords):**
- Integer 1–10 (enforced by Pydantic)

**Category (Keywords):**
- One of: `safety`, `electricity`, `water`, `road`, `sanitation`, `other`

**OTP_MODE:**
- `mock` — Use demo code (111111) for testing without SMS provider
- Any other value — Requires real SMS provider implementation (not yet done)

## Common Issues

### "Invalid or missing X-API-Key"

**Cause:** `AI_WORKER_API_KEY` in frontend `.env.local` doesn't match backend `.env`.

**Fix:**
1. Copy the value from `ai-worker/.env`
2. Paste it into `Frontend/.env.local`
3. Restart both services

### "Cannot reach the backend"

**Cause:** `API_BASE_URL` is incorrect or backend is not running.

**Fix:**
1. Verify backend is running: `curl http://localhost:8000/health`
2. Update `API_BASE_URL` in `Frontend/.env.local` if needed
3. Restart frontend: `npm run dev`

### "Speech model is not available"

**Cause:** Model is still downloading or failed to load.

**Fix:**
1. Wait 1–2 minutes (models load on first run)
2. Pre-download: `python scripts/download_models.py`
3. Check backend logs for detailed error

### "Cannot download model from Hugging Face"

**Cause:** No internet, Hugging Face is down, or token needed.

**Fix:**
1. Set `HF_TOKEN` in `.env` if using a gated model
2. Use `OFFLINE_MODE=true` and pre-cache models
3. Check your internet connection

### "Supabase connection failed"

**Cause:** Wrong URL, key, or project is down.

**Fix:**
1. Verify credentials from Supabase dashboard
2. Check that project is running (dashboard shows green status)
3. Run migrations: `supabase db push`

### "Port 8000 is already in use"

**Cause:** Another service is using that port.

**Fix:**
1. Use a different port: `uvicorn main:app --port 8001`
2. Update `API_BASE_URL` in frontend

## Security Best Practices

1. **Never commit `.env` files** (add to `.gitignore`)
2. **Never commit auto-generated secrets** to version control
3. **Use different keys for each environment** (dev, staging, production)
4. **Rotate secrets regularly** in production
5. **Use `.env.example`** to document which variables are needed (without actual values)
6. **Restrict Supabase service role key** access (backend only, never frontend)
7. **Use HTTPS in production** (never plain HTTP)
8. **Keep HF_TOKEN private** (gated models are access-controlled)

## Useful Commands

### Generate a Secure Random Key

```bash
# On Windows (PowerShell)
[System.Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))

# On macOS/Linux
openssl rand -base64 32

# Or Python
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

### Check Backend Configuration

```bash
curl http://localhost:8000/health | jq
```

Output shows:
- `asr_model` — which speech-to-text model is loaded
- `offline_mode` — whether offline mode is enabled
- `database` — either `supabase` or `memory`

### Verify Frontend Configuration

Check the Next.js build logs:

```bash
npm run build
```

The build process validates that `API_BASE_URL` is a valid URL.

### List All Keyword Categories

```bash
# From ai-worker/
python -c "import json; categories = json.load(open('data/categories.json')); print(list(categories.keys()))"
```

Output:
```
['safety', 'electricity', 'water', 'road', 'sanitation', 'other']
```
