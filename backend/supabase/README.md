# Supabase (local migrations)

The backend reads and writes Supabase through its REST/RPC API and private Storage. This
folder holds the local Supabase configuration and migrations. It is **not** applied to any
hosted project automatically.

## Migrations

Run in filename order and keep the existing filenames:

1. `migrations/20261224000000_init.sql` — core tables (`citizens`, `complaints`, `status_history`, staff)
2. `migrations/20261224000100_staff_roles.sql` — staff roles and officer permissions
3. `migrations/20261224000200_ai_worker.sql` — grouping, urgency keywords, audit, delete-duplicate RPC
4. `migrations/20261224000300_duplicate_review.sql` — duplicate candidates, `previous_link`, candidate RPCs, updated `ja_save_reports`
5. `migrations/20261225000000_auto_merge_scoring.sql` — more categories and keywords, scoring columns, `audit_logs` (apply before deploying this backend)
6. `migrations/20261225001000_complaint_photos.sql` — additive complaint photo metadata table and private `complaint-photos` bucket

Migration 4 is additive and never auto-merges. It creates:
- `complaints.previous_link` for exact undo
- `duplicate_candidates` (`similarity`, `distance_m`, `keyword_score`, `citizen_choice`,
  `decision`, `created_at`, `decided_at`) with RLS enabled and service-role-only access
- RPCs `ja_save_duplicate_candidates`, `ja_candidates`, `ja_decide_candidate`,
  `ja_reset_confirmed_candidates`, and replaces `ja_save_reports` to persist `previous_link`

## Audio bucket

The backend stores recordings in a private Storage bucket named `complaint-audio` under keys
`audio/<32 hex>.<ext>`. Create the bucket as **private** before using the hosted project.
The backend accesses it with `SUPABASE_SECRET_KEY`; never expose that key to the browser.

## Photo bucket

The additive `20261225001000_complaint_photos.sql` migration creates a private
`complaint-photos` bucket and a `complaint_photos` metadata table. Photo bytes live in Storage;
the table stores the server-generated key, owner citizen, optional complaint binding, content
type and size. FastAPI re-encodes uploads and strips EXIF/GPS metadata. Public RLS access is
revoked; officer photo bytes are streamed only through authenticated backend routes.

Draft photos have no `complaint_id` until submission binds them. Abandoned draft uploads are
orphaned until a cleanup policy is implemented; no automatic deletion is configured.

## Applying (requires owner authorization)

Applying migrations to the hosted Supabase project was **not** done by this work. Before
applying to a hosted project, get owner approval, back up data, and inspect with a dry run:

```bash
# Supabase CLI must be installed and the project linked from backend/ or backend/supabase/
supabase db push --dry-run
```

Seed configuration is disabled (`config.jsonc`); no `seed.sql` is needed. The backend seeds
`urgency_keywords` from `backend/data/categories.json` on first run if the table is empty.

## RLS and keys

- `SUPABASE_SECRET_KEY` is server-only (service role). Never put it in a `NEXT_PUBLIC_`
  variable or commit it.
- Tables used only by the backend are service-role only. Legacy JWT keys use an
  `Authorization: Bearer` header; new `sb_secret_` keys use only the `apikey` header.
