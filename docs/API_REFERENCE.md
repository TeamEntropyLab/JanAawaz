# API Reference

Base URL: `http://localhost:8000` locally, or the tunnel URL. Interactive docs: `/docs`.

All routes except `GET /health` require `X-API-Key: <AI_WORKER_API_KEY>`. The Next.js proxy
adds this header server-side. The backend fails closed with `503` when `AI_WORKER_API_KEY` is
empty.

Citizen routes need `Authorization: Bearer <citizen token>`. Officer routes need
`Authorization: Bearer <officer token>`.
Demo officer tokens are limited to dashboard reads (queue, photos, categories, and keywords);
all officer write routes require a real officer token.

## Health

### GET /health
No authentication. Returns `status`, `asr_model`, `offline_mode`, `database`
(`memory` or `supabase`).

## Authentication

### POST /auth/send-otp
Body `{"phone": "+9779812345678"}`. Accepts local (`9812345678`), `977...`, or `+977...`
matching `^9[678]\d{8}$`. In mock mode returns `{"ok": true}`. Non-mock mode returns `503`.
Invalid number returns `422`.

### POST /auth/verify-otp
Body `{"phone": "...", "code": "111111"}`. In `OTP_MODE=mock`, `111111` works for every valid
number without a prior send-OTP call. Wrong code returns `400`; invalid number `422`;
non-mock mode `503`. Returns `{"token": "...", "phone": "+9779XXXXXXXXX"}`. Sessions expire
after 12 hours and are lost on backend restart. `111111` is a development/demo mechanism, not
production authentication.

## Citizen complaints

### POST /complaints/transcribe
Raw audio bytes in the body (browser WebM/MP4/OGG etc.). Requires citizen auth. Max 15 MB,
decoded max 180 seconds. The recording is stored in the private `complaint-audio` bucket
before transcription.

Response:
```json
{
  "transcript": "pothole here",
  "original_transcript": "pothole here",
  "pending_processing": false,
  "audio_key": "audio/0123...cdef.webm"
}
```
If ASR is unavailable, returns `200` with empty transcript, `pending_processing: true`, and
the `audio_key`. Errors: `400` empty, `413` too large, `422` unreadable/too long,
`503` storage failed.

### POST /complaints/duplicates
Body `{"transcript": "...", "lat": 27.7172, "lng": 85.3240}`. Requires citizen auth.
Read-only. Returns up to 3 candidate suggestions:
```json
{"candidates": [{"id": "JA-ABC123", "description": "short snippet", "status": "submitted",
  "location": "...", "similarity": 0.8234, "reason": "Same category, 150 m away, 82% similar wording"}]}
```
Candidates use the hard gates and merge score in `FORMULAS.md`. This preview never merges or
stores anything.

### POST /complaints
Requires citizen auth. Body:
```json
{
  "transcript": "pothole here",
  "original_transcript": "optional original",
  "pending_processing": false,
  "audio_key": "audio/...webm",
  "lat": 27.7172, "lng": 85.3240,
  "address": "", "municipality": "", "ward": "",
  "duplicate_choice": "same",
  "duplicate_of": "JA-ABC123"
}
```
- `transcript` may be empty only when `audio_key` is provided.
- Coordinates must be inside Nepal. `audio_key` must be a valid stored key.
- Every report gets its own group and Research ID. Candidates are saved to
  `duplicate_candidates`; **no merge happens**. `duplicate_choice` is recorded as
  `citizen_choice` (`same`/`different`) on the matching candidate row.
- If embedding/AI is unavailable the complaint is still saved with
  `processing_status = pending_processing`; `processing_pending` is true.

Response:
```json
{"id": "JA-ABC123", "status": "submitted", "submitted_at": "2026-01-15T14:23:45Z",
 "location": "Ward 5, Kathmandu", "processing_pending": false}
```
`status` may be `pending_processing` while processing is pending. Errors: `422` validation,
`503` database/storage unavailable.

### GET /complaints/mine
Requires citizen auth. Lists the citizen's reports (including deleted duplicates they sent).
Never includes phone numbers or full transcripts beyond their own report description.

### GET /complaints/track/{report_id}
Public (no auth). Reference format `JA-XXXXXX`.
```json
{"id": "JA-ABC123", "status": "in_progress", "location": "...",
 "created_at": "...", "updated_at": "...",
 "history": [{"status": "submitted", "at": "...", "note": "..."}]}
```
`updated_at` is the latest `status_history.created_at`, not `complaints.updated_at`. Never
returns phone numbers, audio paths, or transcripts. `404` if not found.

### GET /stats/public
Public. Returns `completed`, `delayed`, `unaddressed`, `total`, `updated_at`.

## Officer routes

### POST /officer/login
Body `{"passcode": "..."}`. Returns `{"token": "..."}`. `401` wrong passcode, `429` after 10
failures in 5 minutes. Shared MVP passcode (`OFFICER_PASSCODE`).

### POST /officer/demo-login
Body `{"username": "..."}`. Trims surrounding whitespace and rejects empty/whitespace-only
values (`422`). Any other username is accepted without credentials or a database lookup.
Returns `{"token": "...", "username": "..."}` with a 12-hour in-memory session. This is an
intentionally insecure, temporary hackathon demo; its token is read-only and does not authorize
officer actions. It is not real officer authentication.

### GET /officer/queue?closed=false
Returns `{"groups": [...], "parameters": {...}, "generated_at": "..."}`. Open or closed
issues, with pending and failed AI reports included. Each member includes:
- `id`, `transcript`, `original_transcript`, `text_en`, `category`, `severity`, `matched`,
  `needs_review`, `status`, `processing_status`, `has_audio`, `place`, `lat`, `lng`,
  `created_at`, `link`, `is_anchor`, `can_undo`, `distance_m`, `similarity`, `reporter`
- `candidates`: list of `{id, similarity, distance_m, citizen_choice, decision, same_group,
  candidate: {id, transcript, status, place, created_at}}`

### POST /officer/reprocess
Officer auth. Triggers immediate retry of pending/failed AI work and translation. Returns
`{"reprocessed": n, "translated": true|false}`.

### POST /officer/candidates/{complaint_id}/{candidate_id}/confirm
Officer auth. Confirms the candidate and merges the newer group into the older group. The
older issue stays the main issue. Both tracking IDs remain valid. Sets `decision =
confirmed`. `404` unknown candidate, `409` already same issue/confirmed.

### POST /officer/candidates/{complaint_id}/{candidate_id}/reject
Officer auth. Sets `decision = rejected`; merges nothing. `409` if already confirmed (undo the
merge first).

### POST /officer/reports/{report_id}/unmerge
Officer auth. Moves this report into its own new group. Sets `previous_group_id` so undo works.

### POST /officer/reports/{report_id}/undo
Officer auth. Restores the previous group and link from `previous_group_id`/`previous_link`
and resets confirmed candidate rows to `pending`. `409` if nothing to undo.

### DELETE /officer/reports/{report_id}
Officer auth. Permanently removes a later report in an officially merged issue, keeping its
tracking ID in `deleted_complaints` and counting its sender as a supporter. `409` for single
reports or the anchor.

### POST /officer/groups/{group_id}/merge
Officer auth. Body `{"target_group_id": "..."}`. Manual group merge.

### POST /officer/groups/{group_id}/status
Officer auth. Body `{"status": "under_review|in_progress|resolved|rejected", "note": "..."}`.
`note` is public and logged in status history.

## Keyword routes (officer auth)

- `GET /officer/keywords`
- `POST /officer/keywords` body `{"word","category","severity"}`
- `PUT /officer/keywords/{keyword_id}`
- `DELETE /officer/keywords/{keyword_id}`

Categories: `safety`, `electricity`, `water`, `road`, `sanitation`, `other`. Severity 1–10.
Changes rescore open reports and return `rescored`.

## Error format

```json
{"detail": "Human-readable message"}
```
Common codes: 400, 401, 403, 404, 409, 413, 422, 429, 503.

## Added officer routes

- `GET /officer/categories`: category rules from `data/categories.json`.
- `GET /officer/audit`: latest 200 `audit_logs` entries.

`POST /complaints` accepts `location_source` (`gps` or `map_pin`, default `map_pin`).
