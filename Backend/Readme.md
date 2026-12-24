# Supabase Database

The database schema for JanAawaz lives here. The FastAPI backend code is in `../ai-worker/`.

## Overview

JanAawaz uses Supabase (PostgreSQL + managed APIs) as its primary data store. The database holds:

- **Complaints** — submitted issues with transcripts, location, category, severity
- **Citizens** — anonymous complaint reporters (phone hash only)
- **Staff** — officer accounts for the management console (future)
- **Keywords** — officer-editable categories and severity levels
- **Status History** — audit trail of all complaint state changes
- **Deleted Records** — soft-delete markers for merged/deleted complaints
- **Audit Logs** — keyword changes and administrative actions

## Schema

### Core Tables

**complaints**

Stores individual complaint reports.

| Column | Type | Notes |
|--------|------|-------|
| `tracking_id` | TEXT PRIMARY KEY | Research ID (e.g., `JA-ABC123`) |
| `citizen_id` | TEXT | Hash of citizen's phone (never the actual number) |
| `edited_transcript` | TEXT | Cleaned, normalized complaint text |
| `original_transcript` | TEXT | Exact text from voice or manual input (immutable after creation) |
| `latitude` | FLOAT | Location coordinate |
| `longitude` | FLOAT | Location coordinate |
| `address` | TEXT | Optional manual address |
| `municipality` | TEXT | Administrative division |
| `ward` | TEXT | Ward number within municipality |
| `embedding` | FLOAT8[] | 384-dim embedding vector (for similarity matching) |
| `category` | TEXT | Classification (safety, electricity, water, road, sanitation, other) |
| `severity` | INT | Severity level (1–10) |
| `matched` | JSONB | Matched keywords from classification |
| `needs_review` | BOOLEAN | Flag if no keywords matched |
| `status` | TEXT | submitted, pending_processing, under_review, in_progress, resolved, rejected |
| `processing_status` | BOOLEAN | True if pending embedding or translation |
| `created_at` | TIMESTAMP | When submitted |
| `group_id` | TEXT | Groups merged complaints together |
| `previous_group_id` | TEXT | For undo operations |
| `declined_group` | TEXT | Group citizen explicitly rejected |
| `link_type` | TEXT | How merged: new, auto, citizen, officer_merged, officer_unmerged |
| `text_en` | TEXT | English translation (filled by background job) |

**citizens**

Minimal citizen records (phone hashes only).

| Column | Type | Notes |
|--------|------|-------|
| `id` | TEXT PRIMARY KEY | Hash of phone number + pepper |
| `created_at` | TIMESTAMP | When first complaint was submitted |

**staff** (Planned; not yet implemented)

Officer accounts for the management console.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PRIMARY KEY | |
| `email` | TEXT | Officer email |
| `is_active` | BOOLEAN | Whether the officer can currently modify complaints |
| `created_at` | TIMESTAMP | |

**status_history**

Audit trail of complaint status changes.

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PRIMARY KEY | |
| `tracking_id` | TEXT FK | References complaints.tracking_id |
| `status` | TEXT | The new status |
| `public_note` | TEXT | Note visible to the citizen (optional) |
| `changed_by` | TEXT | Officer ID (empty for now) |
| `created_at` | TIMESTAMP | When changed |

**urgency_keywords**

Officer-editable keyword list for classification.

| Column | Type | Notes |
|--------|------|-------|
| `id` | INT PRIMARY KEY | |
| `word` | TEXT | Keyword or phrase |
| `category` | TEXT | Category (safety, electricity, water, road, sanitation, other) |
| `severity` | INT | Severity (1–10) |

**keyword_audit**

Track changes to keywords (audit trail).

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PRIMARY KEY | |
| `keyword_id` | INT | The keyword that was changed |
| `action` | TEXT | added, updated, deleted |
| `rescored_reports` | INT | How many complaints were re-scored |
| `changed_by` | TEXT | Officer ID (empty for now) |
| `created_at` | TIMESTAMP | |

**deleted_complaints**

Soft-delete records for merged/deleted complaints.

| Column | Type | Notes |
|--------|------|-------|
| `id` | TEXT PRIMARY KEY | The deleted complaint's tracking_id |
| `main_id` | TEXT | The complaint it was merged into |
| `citizen_id` | TEXT | Citizen who submitted it |
| `created_at` | TIMESTAMP | When originally submitted |

### Storage Buckets

**complaint-audio** (private)

Planned for storing audio recordings. Currently not used (audio is transcribed and discarded).

## Row-Level Security (RLS)

**Status:** RLS is **enabled** with **no policies** currently defined.

**Current access control:**

- **Service role key (backend):** Full read/write access
- **Anon key (browser):** No access

**Why no policies?** The frontend never connects directly to Supabase. All data access goes through the backend, which uses the service role key. This keeps the backend logic centralized and secure.

**Future:** When staff accounts are implemented, define policies per officer role (read their own jurisdiction, etc.).

## Setup Instructions

### 1. Create a Supabase Project

1. Go to https://supabase.com and sign up (free tier available).
2. Create a new project. Choose your region and set a password.
3. Wait for provisioning (2–5 minutes).

### 2. Get Your Credentials

1. Go to **Settings** → **API**.
2. Copy the **Project URL** (e.g., `https://abc123.supabase.co`).
3. Copy the **Service Role Key** (not the anon key).
4. Add them to `ai-worker/.env`:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=your-service-role-key
```

### 3. Run Migrations

Install the Supabase CLI:

```bash
npm install -g supabase
```

Link to your project:

```bash
# From the project root
supabase login
supabase link --project-ref your-project-ref
```

Push migrations:

```bash
supabase db push
```

This creates all tables, indexes, and policies.

### 4. Verify Connection

Restart the backend:

```bash
cd ai-worker
uvicorn main:app --reload
```

Check the health endpoint:

```bash
curl http://localhost:8000/health | jq
```

The `database` field should show `supabase`.

## Migrations

### Directory Structure

```
Backend/supabase/migrations/
├── 20240101120000_init_schema.sql
├── 20240110140000_add_staff_table.sql
└── ...
```

Each file is a versioned migration. The timestamp ensures they run in order.

### Creating a New Migration

```bash
supabase migration new descriptive_name
```

This creates a new `.sql` file with a timestamp. Edit it and add your SQL, then:

```bash
supabase db push
```

### Rules

1. **Never edit applied migrations.** Create new ones instead.
2. **Test migrations locally** before pushing to production.
3. **Document breaking changes** in the migration file.
4. **Use idempotent SQL** where possible (e.g., `CREATE TABLE IF NOT EXISTS`).

## Code Integration

### Backend Access Pattern

The backend accesses the database through `store.py`:

```python
from store import SupabaseStore

store = SupabaseStore(SUPABASE_URL, SUPABASE_SECRET_KEY)
report = store.get_report("JA-ABC123")  # Fetch a complaint
store.add_report(report)  # Save a complaint
```

**Key methods in `store.py`:**

- `add_report(report)` — Insert new complaint
- `get_report(report_id)` — Fetch single complaint
- `list_reports()` — Fetch all complaints
- `save_reports(reports)` — Batch update complaints
- `add_keyword(word, category, severity)` — Add keyword
- `update_keyword(id, ...)` — Update keyword
- `delete_keyword(id)` — Delete keyword
- `delete_report(report, main)` — Soft-delete (mark as merged into another)

### Data Privacy

**What the frontend never sees:**

- Phone numbers or hashes
- Full transcripts (original or edited)
- Citizen IDs
- Staff IDs
- Internal processing status

**What citizens can see (tracking page):**

- Status of their complaint
- Location (address or coordinates)
- Status history with timestamps
- Public notes from officers

**What officers can see (dashboard):**

- All complaints in their queue
- Transcripts and locations
- Classification and severity
- Merged/deleted status
- Citizen contact info (for follow-up)

## Seed Data

Initial keywords come from `ai-worker/data/categories.json`. They're loaded into the database on first backend startup via `MemoryStore.seed_rows()`.

To add more keywords, either:

1. Edit `categories.json` and restart the backend, or
2. Use the officer console to add them via `/officer/keywords` endpoint

## Common Operations

### Export All Complaints

```sql
SELECT tracking_id, edited_transcript, category, severity, status, created_at 
FROM complaints 
ORDER BY created_at DESC;
```

### Find Complaints in a Specific Area

```sql
SELECT tracking_id, municipality, ward, status 
FROM complaints 
WHERE municipality = 'Kathmandu' AND status NOT IN ('resolved', 'rejected')
ORDER BY created_at;
```

### Audit Trail for a Complaint

```sql
SELECT tracking_id, status, public_note, created_at 
FROM status_history 
WHERE tracking_id = 'JA-ABC123' 
ORDER BY created_at DESC;
```

### Find Keywords Changed by Officers

```sql
SELECT keyword_id, action, rescored_reports, created_at 
FROM keyword_audit 
ORDER BY created_at DESC;
```

## Troubleshooting

### "Cannot connect to Supabase"

1. Verify `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are correct (copy from the dashboard).
2. Check that your Supabase project is running (https://supabase.com/dashboard).
3. Ensure migrations have been run: `supabase db push`.

### "Migration failed"

1. Check the error message carefully—it usually tells you what SQL failed.
2. Roll back the failed migration: `supabase db pull` (if using local mode).
3. Fix the SQL and try again: `supabase db push`.

### "RLS policy denied"

This should not happen with current setup (no policies defined). If it does, verify you're using the **service role key**, not the anon key.

## Planned Improvements

- [ ] Staff authentication and per-officer RLS policies
- [ ] SMS provider integration (currently mock OTP)
- [ ] Real audio storage in `complaint-audio` bucket
- [ ] Automatic backup and archival policies
- [ ] Performance indexes on frequently-filtered columns

## Security Notes

**Keys:**

- **Service Role Key:** Never share or commit. It has full database access. Use `.env` files, not code.
- **Anon Key:** Only for browser access (not used in JanAawaz currently).
- **API Key (AI_WORKER_API_KEY):** Protects the backend API from public abuse. Also in `.env`.

**RLS:**

Currently disabled (no policies). This is intentional since the backend is the single access point. When officer roles are added, define policies like:

```sql
CREATE POLICY "Officers see only their municipality" 
ON complaints 
FOR SELECT 
USING (municipality = auth.jwt() ->> 'municipality');
```

**Data Retention:**

- Currently no automatic deletion.
- Plan: Archive complaints older than X years.
- Soft-deletes are used for merged complaints (not hard-deleted).

## Support

For database issues or questions:

1. Check Supabase docs: https://supabase.com/docs
2. Review the migration files in `Backend/supabase/migrations/`
3. Test queries in the Supabase dashboard (SQL editor)
4. Check the backend logs: `uvicorn main:app --log-level debug`