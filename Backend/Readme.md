# Backend

The database lives here. The FastAPI code is in `../ai-worker`.

## Schema (supabase/migrations)
- citizens, complaints, status_history, duplicate_candidates, staff
- Added by the app: urgency_keywords, keyword_audit, deleted_complaints
- Private storage bucket: complaint-audio (not used yet: recordings are not kept)
- RLS is on with no policies: only the backend (secret key) has access

## Rules for backend code
- The app saves through `ja_save_reports` and `ja_delete_duplicate`. There are no staff accounts yet, so `changed_by` is empty; use `set_complaint_status` once there are
- Only an active manager can set urgency (`urgency_set_by`)
- `original_transcript` can't be changed once written
- Tracking page must not expose phone, names, audio, transcripts or staff IDs

## Setup
1. Put `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `ai-worker/.env`
2. `npx supabase login`
3. `npx supabase link --project-ref sssabxssrfvyoyogcdlo`
4. `npx supabase db push` (only for new migrations)

Never edit an applied migration; add one with `npx supabase migration new <name>`.

## Not decided
Staff login, SMS provider, final duplicate thresholds.