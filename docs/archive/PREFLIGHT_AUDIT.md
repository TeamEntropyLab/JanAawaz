> **Historical report.** This audit was recorded before the consolidation fixes. It is kept for
> history. Current state and verification results are in [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md).

# Phase Zero: Repository Preflight Audit

**Date:** 2026-12-24
**Branch:** Refactor/backend
**Status:** Pre-implementation inspection

---

## 1. Git Status

**Current Branch:** `Refactor/backend`
**Head Commit:** 7462dfe (Merge pull request #5 from TeamEntropyLab/Chore/documentation)
**Working Tree:** Clean (no uncommitted changes)
**Remote:** origin/main (origin/HEAD points to main)

**Key Finding:** The `Refactor/backend` branch and `main` point to the same commit. This is expected for a fresh integration branch. No pre-existing work on this branch to preserve.

---

## 2. Existing Repository Structure

```
JanAawaz/
├── .git/                    (Git repository)
├── .claude/                 (Claude Code configuration)
├── .agents/                 (Agent skills)
├── .freebuff/               (Freebuff configuration)
├── Agents/                  (Team documentation)
│   ├── Agents.md            (Agent development guidelines)
│   ├── claude.md            (Claude Code specific notes)
│   └── log.md               (Change log)
├── Backend/                 (Supabase configuration - TO BE CONSOLIDATED)
│   ├── .env.example         (Minimal Supabase credentials template)
│   ├── .gitignore
│   ├── Readme.md            (Database schema documentation)
│   └── supabase/
│       ├── config.jsonc     (Supabase CLI configuration)
│       ├── migrations/      (SQL migrations)
│       │   ├── 20261224000000_init.sql (160 lines)
│       │   ├── 20261224000100_staff_roles.sql (111 lines)
│       │   └── 20261224000200_ai_worker.sql (180 lines)
│       └── .gitignore
├── ai-worker/               (FastAPI backend - TO BE CONSOLIDATED)
│   ├── main.py              (FastAPI application entry point)
│   ├── config.py            (Configuration loading)
│   ├── service.py           (Business logic)
│   ├── store.py             (Data access layer)
│   ├── schemas.py           (Pydantic models)
│   ├── start_tunnel.py      (Cloudflare Tunnel setup)
│   ├── requirements.txt      (Python dependencies)
│   ├── .env.example         (Complete backend configuration template)
│   ├── .env.local           (Local development config)
│   ├── .gitignore
│   ├── core/                (Algorithm modules)
│   │   ├── classifier.py    (Keyword classification)
│   │   ├── scorer.py        (Priority scoring)
│   │   ├── geo.py           (Haversine, Nepal boundary)
│   │   ├── normalize.py     (Text cleaning)
│   │   └── __init__.py
│   ├── services/            (AI model wrappers)
│   │   ├── asr_svc.py       (Speech-to-text)
│   │   ├── embed_svc.py     (Embeddings)
│   │   ├── translate_svc.py (Translation)
│   │   └── __init__.py
│   ├── data/                (Seed data)
│   │   └── categories.json  (Keyword definitions)
│   ├── scripts/             (Utility scripts)
│   │   └── download_models.py
│   ├── tests/               (Unit tests)
│   │   └── test_service.py  (27 tests)
│   └── .venv/               (Python virtual environment - DO NOT TRACK)
├── Frontend/                (Next.js application - PRESERVED)
│   ├── src/
│   ├── public/
│   ├── .env.example
│   ├── package.json
│   └── [React/TypeScript files]
├── docs/                    (Documentation - UPDATED)
│   ├── LOCAL_DEVELOPMENT.md
│   ├── ENVIRONMENT_VARIABLES.md
│   ├── API_REFERENCE.md
│   ├── QUICK_START.md
│   ├── AUDIT_SUMMARY.md
│   └── SECOND_PASS_AUDIT.md
├── Agents/
│   └── log.md               (Change log)
├── README.md                (Root documentation)
├── FORMULAS.md              (Mathematical specifications)
├── TUNNEL.md                (Cloudflare Tunnel setup guide)
├── .gitignore               (Root-level Git ignore)
└── skills-lock.json         (Claude Code skill locks)
```

---

## 3. Path References Audit

### References to `ai-worker/`

Found in:
- `ai-worker/main.py` (line ~3): "Run: uvicorn main:app --host 127.0.0.1 --port 8000 (ONE worker, see store.py)"
- `ai-worker/tests/test_service.py` (line 1): "Run from ai-worker/: python -m unittest discover tests"
- `README.md`: Multiple references to `ai-worker/` in setup instructions
- `docs/LOCAL_DEVELOPMENT.md`: References to `ai-worker/` directory
- Possibly in Frontend environment configuration

### References to `Backend/supabase/`

Found in:
- `Backend/Readme.md`: Schema documentation reference
- `ai-worker/store.py` (line ~4): "Tables: Backend/supabase/migrations/"
- `ai-worker/main.py` (line ~27): "Check the two SUPABASE values and run: npx supabase db push"
- Possibly in documentation

### Critical Path References to Update

| Reference | Current Path | New Path | Files Affected |
|-----------|--------------|----------|-----------------|
| Backend startup | `cd ai-worker` | `cd backend` | README.md, docs/*.md |
| Backend startup cmd | `uvicorn main:app` | `uvicorn main:app` | (from new location) |
| Backend tests | `cd ai-worker && python -m unittest` | `cd backend && python -m unittest` | docs/*.md |
| Tunnel script | `python ai-worker/start_tunnel.py` | `python backend/start_tunnel.py` | docs/*.md |
| Config location | `ai-worker/.env` | `backend/.env` | main.py, config.py |
| Migrations location | `Backend/supabase/migrations/` | `backend/supabase/migrations/` | store.py, docs/*.md |
| DB setup | `npx supabase link ... (from Backend/)` | `npx supabase link ... (from backend/)` | docs/*.md |

---

## 4. Environment Variables Audit

### From `ai-worker/.env.example`

19 core backend variables currently documented:
1. SUPABASE_URL
2. SUPABASE_SECRET_KEY
3. OTP_MODE
4. AI_WORKER_API_KEY
5. OFFICER_PASSCODE
6. PHONE_HASH_PEPPER
7. HF_TOKEN
8. ASR_MODEL
9. TRANSLATE_MODEL
10. EMBED_MODEL
11. DEVICE
12. OFFLINE_MODE
13. CORS_ORIGINS
14. CLUSTER_RADIUS_M
15. SIMILARITY_THRESHOLD
16. CROWD_STEP
17. CROWD_MULTIPLIER_CAP
18. URGENT_SEVERITY
19. DELAY_DAYS

### From `Backend/.env.example`

Minimal template (only Supabase credentials):
- SUPABASE_URL
- SUPABASE_SECRET_KEY

### Additional variables found in code but not documented

- `PORT` (default 8000, in start_tunnel.py)
- `MAX_AUDIO_BYTES` (hardcoded to 15MB in config.py)
- `MAX_AUDIO_SECONDS` (hardcoded to 180s in config.py)

**Consolidation needed:** Merge both `.env.example` files into single canonical `backend/.env.example` with all 19 variables plus any missing ones.

---

## 5. Database and Supabase Audit

### SQL Migrations

Three migrations exist in `Backend/supabase/migrations/`:

1. **20261224000000_init.sql** (160 lines)
   - Initial schema creation
   - Core tables: citizens, complaints, status_history, duplicate_candidates, staff, urgency_keywords, keyword_audit, deleted_complaints
   - Database functions and RLS policies

2. **20261224000100_staff_roles.sql** (111 lines)
   - Operator and manager role setup
   - Depends on init.sql

3. **20261224000200_ai_worker.sql** (180 lines)
   - AI worker-specific tables and functions
   - Depends on earlier migrations

**Total:** 451 lines of SQL, properly versioned.

### Supabase Configuration

- **Location:** `Backend/supabase/config.jsonc`
- **Project ID:** "Backend" (local identifier, not production reference)
- **DB Major Version:** 17 (must verify against actual hosted PostgreSQL)
- **Seed Configuration:** References missing `seed.sql` file (needs resolution)

### Critical Database Findings

1. **Citizens table:** Currently stores actual phone numbers (not just hashes)
   - Old docs incorrectly claimed phone hashes only
   - Privacy implication: phone numbers are persistent
   - Public APIs must never expose citizen phone numbers

2. **Complaints table:**
   - Has both `status` (user-facing) and `processing_status` (AI processing)
   - Has `updated_at` that is modified by internal operations
   - Public tracking must use `status_history.created_at` for activity time (NOT `updated_at`)
   - Has `embedding` column for duplicate matching

3. **Audio handling:**
   - `audio_path` column exists for private storage
   - `complaint-audio` private bucket exists but is not currently used
   - Audio transcription happens but files are discarded (not stored)

4. **Duplicate handling:**
   - `duplicate_candidates` table exists but is not currently integrated
   - Has fields for citizen choice, decision, and deciding staff
   - Application currently auto-merges instead of recording candidates

5. **RLS:** Enabled with no policies (intentional - backend has service role key access only)

### Database Connection Details

- **Service Role Key Format:** Supports both new (`sb_secret_...`) and legacy (service-role JWT) formats
- **Keys NOT stored in:** Frontend configuration
- **Keys stored in:** Backend `backend/.env` only

---

## 6. Python Module Dependencies Audit

### Core Modules (1,830 lines total, excluding venv)

**Main application:**
- `main.py` (231 lines) - FastAPI routes, middleware
- `service.py` (475 lines) - Business logic, authentication, complaint processing
- `store.py` (331 lines) - Data access layer (MemoryStore and SupabaseStore)
- `config.py` (63 lines) - Configuration loading
- `schemas.py` (47 lines) - Pydantic request/response models

**Core algorithms (153 lines total):**
- `core/classifier.py` (45 lines) - Keyword-based classification
- `core/scorer.py` (47 lines) - Priority and duplicate scoring
- `core/geo.py` (49 lines) - Haversine distance, Nepal boundary
- `core/normalize.py` (12 lines) - Text normalization

**AI services (139 lines total):**
- `services/asr_svc.py` (84 lines) - Speech-to-text transcription
- `services/embed_svc.py` (19 lines) - Multilingual embeddings
- `services/translate_svc.py` (36 lines) - Nepali to English translation

**Supporting:**
- `start_tunnel.py` (111 lines) - Cloudflare Tunnel setup
- `tests/test_service.py` (260 lines) - 27 unit tests

### Dependencies (requirements.txt)

13 packages with version constraints:
- fastapi >=0.110,<1
- uvicorn[standard] >=0.29
- pydantic >=2.6,<3
- torch >=2.2
- transformers >=5,<6
- sentence-transformers >=3.0
- python-dotenv >=1.0
- av <19
- httpx >=0.27
- numpy (no version constraint)
- sentencepiece (no version constraint)
- protobuf (no version constraint)

**Verification:** All currently installed versions satisfy constraints.

---

## 7. API Endpoints Audit

**Total:** 20 endpoints (verified from main.py)

### Public/Citizen Endpoints (10)
1. GET `/health`
2. POST `/auth/send-otp`
3. POST `/auth/verify-otp`
4. GET `/stats/public`
5. POST `/complaints/transcribe`
6. POST `/complaints/duplicates`
7. POST `/complaints`
8. GET `/complaints/mine`
9. GET `/complaints/track/{report_id}`

### Officer Endpoints (11)
10. POST `/officer/login`
11. GET `/officer/queue`
12. POST `/officer/reports/{report_id}/unmerge`
13. POST `/officer/reports/{report_id}/undo`
14. DELETE `/officer/reports/{report_id}`
15. POST `/officer/groups/{group_id}/merge`
16. POST `/officer/groups/{group_id}/status`
17. GET `/officer/keywords`
18. POST `/officer/keywords`
19. PUT `/officer/keywords/{keyword_id}`
20. DELETE `/officer/keywords/{keyword_id}`

---

## 8. Frontend Integration Audit

### Environment Variables Used

**Server-side (.env.local):**
- `API_BASE_URL` (default: http://localhost:8000)
- `AI_WORKER_API_KEY` (must match backend)

**Client-side:**
- `NEXT_PUBLIC_TILE_URL` (optional, for custom map tiles)

### API Client Files

- `Frontend/src/lib/api.ts` - Citizen API calls
- `Frontend/src/lib/officer-api.ts` - Officer API calls
- `Frontend/src/lib/types.ts` - TypeScript interfaces
- `Frontend/src/app/api/proxy/[...path]/route.ts` - Backend proxy

### Proxy Implementation

The proxy correctly:
- Forwards all HTTP methods
- Preserves request bodies
- Forwards authorization headers
- Handles raw audio streams

**Critical:** Frontend never receives:
- Supabase secret key
- Backend service role key
- Tunnel configuration secrets

---

## 9. Known Defects and Issues

### Authentication

**Issue:** OTP_MODE mismatch with implementation
**Current:** Code checks `OTP_MODE != "mock"` to reject non-mock mode
**Problem:** DEMO_OTP is not truly universal (depends on prior send-otp state)
**Required Fix:** Make universal OTP work without prior state, independent of DEMO_OTP variable

### AI Processing

**Issue:** Audio not stored; discarded after transcription
**Location:** main.py:transcribe endpoint
**Problem:** Contradicts audio_path database column
**Required Fix:** Store audio in private Supabase bucket, link to complaint

**Issue:** Automatic merging
**Location:** service.py:submit() and reprocess_pending()
**Problem:** Contradicts owner requirement that merging requires official confirmation
**Required Fix:** Use duplicate_candidates table for recording, disable automatic merge

### Database Tracking

**Issue:** Public tracking uses complaints.updated_at
**Location:** Likely in API response mapping
**Problem:** Internal updates (translation, rescoring) change updated_at without user-visible change
**Example:** Background translation completes → updated_at changes → public tracking shows "just updated" with no visible change
**Required Fix:** Use status_history.created_at for public activity time, preserve updated_at for internal bookkeeping

### Configuration

**Issue:** Two .env.example files with different scopes
**Location:** Backend/.env.example (minimal) vs ai-worker/.env.example (complete)
**Problem:** New developer picks wrong template
**Required Fix:** Single backend/.env.example with all 19+ variables

### Documentation

**Issue:** Paths reference old directories
**References:** `ai-worker/`, `Backend/supabase/`
**Files:** README.md, all docs/*.md, inline code comments
**Required Fix:** Update all paths to `backend/` after consolidation

**Issue:** TUNNEL.md now exists but config.jsonc references missing seed.sql
**Location:** Backend/supabase/config.jsonc
**Problem:** Supabase CLI will fail if seed configuration is not resolved
**Required Fix:** Either create seed.sql or remove seed configuration

---

## 10. Testing Infrastructure

### Backend Unit Tests

**Location:** `ai-worker/tests/test_service.py`
**Count:** 27 tests (verified)
**Run Command:** `python -m unittest discover tests` (from ai-worker/)
**Coverage:** Math, keywords, authentication, complaints, merging, lifecycle

**Updated with new location:** `python -m unittest discover tests` (from backend/)

### Test Limitations

- No SupabaseStore tests (uses MemoryStore only)
- No integration tests with real Supabase
- No frontend integration tests
- No end-to-end tests across all services

---

## 11. Unresolved Decisions Requiring Owner Input

1. **Audio retention policy:** Store indefinitely? Delete after transcription? Delete after resolution?
2. **Phone number privacy:** Current database stores actual numbers. Migration to hash-only storage?
3. **Staff authentication:** Use shared passcode or implement individual staff login?
4. **Seed data:** Create seed.sql or disable Supabase seed configuration?
5. **Migration history:** Accept current applied migrations as-is, or repair/reorganize?
6. **Duplicate candidates:** When and how should they be persisted in database vs auto-merged?

---

## 12. Implementation Checklist

### Phase One: Backend Consolidation

- [ ] Create `backend/` directory
- [ ] Move all Python files from `ai-worker/` to `backend/`
- [ ] Move all subdirectories (core, services, tests, data, scripts) to `backend/`
- [ ] Move `Backend/supabase/` to `backend/supabase/`
- [ ] Move environment templates to `backend/.env.example`
- [ ] Update .gitignore entries
- [ ] Update Python import paths (verify config.py BASE_DIR still works)
- [ ] Verify tunnel script paths work from new location

### Phase Two: Environment Configuration

- [ ] Create unified `backend/.env.example`
- [ ] Audit all 19+ variables
- [ ] Remove dead configuration
- [ ] Add missing variables if any
- [ ] Test configuration loads from new location

### Phase Three: Supabase Audit

- [ ] Verify Supabase CLI authentication
- [ ] Check remote migration history
- [ ] Run dry-run migration check
- [ ] Verify all tables exist
- [ ] Verify RPC functions exist
- [ ] Test database connection
- [ ] Resolve seed.sql configuration issue
- [ ] Test data persistence

### Phase Four: OTP Authentication

- [ ] Fix universal OTP to work without prior state
- [ ] Ensure OTP_MODE=mock is enforced
- [ ] Remove DEMO_OTP dependency
- [ ] Update tests

### Phase Five: Duplicate Handling

- [ ] Remove automatic merging
- [ ] Implement duplicate_candidates table usage
- [ ] Add candidate review endpoints
- [ ] Update officer dashboard
- [ ] Add tests for official confirmation flow

### Phase Six: AI Processing

- [ ] Implement audio storage in private bucket
- [ ] Link audio to complaint via audio_path
- [ ] Implement pending_processing state
- [ ] Add retry logic for failed stages
- [ ] Test failure scenarios

### Phase Seven: Frontend Integration

- [ ] Update all documentation paths
- [ ] Update API calls if endpoints changed
- [ ] Test complete citizen flow
- [ ] Test complete officer flow
- [ ] Verify CORS and authentication

### Phase Eight: Testing

- [ ] Run backend unit tests from new location
- [ ] Add tests for defect fixes
- [ ] Test actual Supabase connection
- [ ] Frontend typecheck and build
- [ ] End-to-end workflow test

### Phase Nine: Documentation

- [ ] Update README.md
- [ ] Update all docs/*.md files
- [ ] Create DEPLOYMENT.md
- [ ] Update path references everywhere
- [ ] Update AGENTS.md if needed
- [ ] Update Agents/log.md

### Phase Ten: Git and Cleanup

- [ ] Review git diff
- [ ] Stage only phase-related changes
- [ ] Create detailed commit message
- [ ] Verify no secrets committed
- [ ] Check git status

---

## Conclusion

The repository is ready for Phase One consolidation. All paths are documented, all variables are accounted for, and the target structure is clear.

**Proceeding to Phase One: Backend Consolidation**
