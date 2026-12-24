# Backend

Only the database is set up. No FastAPI code yet.

## Schema (supabase/migrations)
- citizens, complaints, status_history, duplicate_candidates, staff
- Private storage bucket: complaint-audio
- RLS is on with no policies: only the backend (secret key) has access

## Rules for backend code
- Change status with `set_complaint_status(p_complaint_id, p_staff_id, p_status, p_public_note)`
- Only an active manager can set urgency (`urgency_set_by`)
- `original_transcript` can't be changed once written
- Tracking page must not expose phone, names, audio, transcripts or staff IDs

## Setup
1. Copy `.env.example` to `.env` and fill it in
2. `npx supabase login`
3. `npx supabase link --project-ref sssabxssrfvyoyogcdlo`
4. `npx supabase db push` (only for new migrations)

Never edit an applied migration; add one with `npx supabase migration new <name>`.

## Not decided
Staff login, AI models, SMS provider, duplicate thresholds.