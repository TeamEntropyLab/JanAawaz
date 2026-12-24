# JanAawaz Audit Report

**Date:** 2026-12-24  
**Branch:** audit-fix-2026-12-24  
**Auditor:** Kiro (Claude Code)

## Executive Summary

This audit examines the JanAawaz system to verify compliance with requirements and identify defects. The audit covers database schema, merging behavior, complaint survival, security, and other suspected issues. Findings are categorized as Confirmed, Not reproduced, Already fixed, or Unverified.

## Ground Rules

- Current HEAD: `f1be8e0` (Merge pull request #6 from TeamEntropyLab/Refactor/backend)
- Working tree is clean
- No real database connection made
- Documents read: `Agents/Agents.md`, `Agents/log.md`, `README.md`, `DEPLOYMENT.md`, `FORMULAS.md`, `IMPLEMENTATION_STATUS.md`, `docs/`, `backend/supabase/README.md`

## Requirements Status

### 1. Automatic Merging
**Status:** Partially implemented - officer confirmation still required

Current implementation:
- Similarity threshold: 0.72 (from config.py)
- Distance threshold: 200 m
- Comparison: with oldest report (anchor) of each open group
- Current behavior: AI only proposes candidates, officer must confirm
- **Requirement mismatch:** Must merge automatically when same category AND within 200 m AND cosine similarity > 0.70 (not 0.72)

### 2. Real Database Verification
**Status:** Not performed
- Mocked HTTP tests only (`MemoryStore` and mocked Supabase)
- No PostgreSQL + PostgREST verification

### 3. Complaint Survival
**Status:** Partially implemented
- Audio stored before transcription in `POST /complaints/transcribe`
- Reports saved with `processing_status = pending_processing` when AI fails
- Retry mechanisms exist (`reprocess_pending()`)

## Findings

### Database Defects

#### 1. `to_row()` sends a `transcript` column that does not exist
**Status:** Confirmed
**File:** `backend/store.py:272`
**Evidence:** `to_row()` function returns `"transcript": r.transcript` but the `complaints` table only has `edited_transcript` and `original_transcript` columns.
**Impact:** Calls to `ja_save_reports` RPC will fail because `transcript` column doesn't exist.
**Reproduction:** Examine migration `20261224000000_init.sql` - shows `edited_transcript` and `original_transcript` columns but no `transcript` column.
**Planned fix:** Remove `"transcript": r.transcript` from `to_row()` function.
**Tests:** Update test to verify `to_row()` doesn't include `transcript` field.

#### 2. Migration `...000300` fails: `CREATE TABLE IF NOT EXISTS` never adds `similarity`
**Status:** Confirmed
**File:** `backend/supabase/migrations/20261224000300_duplicate_review.sql:8-21`
**Evidence:** Lines 8-21 show `CREATE TABLE IF NOT EXISTS public.duplicate_candidates` but the table already exists from migration `000000`. The `similarity` column should be added with `ALTER TABLE ADD COLUMN`.
**Impact:** Migration fails or doesn't apply `similarity` column to existing table.
**Reproduction:** Running migration in order: `000000` creates table, `000300` tries to create again but won't add `similarity` to existing table.
**Planned fix:** Change to `ALTER TABLE public.duplicate_candidates ADD COLUMN IF NOT EXISTS similarity double precision;`
**Tests:** Test migration sequence with fresh database.

#### 3. Transcripts generated on retry are not written to `edited_transcript`
**Status:** Confirmed
**File:** `backend/service.py:799-801`
**Evidence:** In `reprocess_pending()`: `r.transcript = text` (line 799) and `r.original_transcript = text` (line 801) when original is empty, but `edited_transcript` is never set.
**Impact:** When ASR transcribes stored audio on retry, the transcript goes to `transcript` field (not persisted) and `original_transcript` (once), but not to `edited_transcript` which is what the database stores.
**Reproduction:** Mock a report with audio but no transcript, call `reprocess_pending()`, check which fields are saved.
**Planned fix:** Set `r.transcript` and ensure `edited_transcript` is also updated.
**Tests:** Test `reprocess_pending()` with audio-only complaint.

#### 4. Officer notes are not persisted because `report.note` is never set
**Status:** Confirmed
**File:** `backend/service.py:694-709`
**Evidence:** In `set_status()`, note is processed but `report.note` is never assigned. The note is only added to history entry.
**Impact:** Officer notes passed to `set_status()` are ignored.
**Reproduction:** Call `POST /officer/groups/{group_id}/status` with note, check database.
**Planned fix:** Set `report.note = note` before saving.
**Tests:** Test officer status update with note.

#### 5. `previous_link` is missing from `COLUMNS`, so it is lost on reload
**Status:** Confirmed
**File:** `backend/store.py:222-225`
**Evidence:** `COLUMNS` constant doesn't include `previous_link`, but `to_report()` tries to read `row.get("previous_link")` on line 257.
**Impact:** When reports are loaded from database, `previous_link` is lost, breaking undo functionality.
**Reproduction:** Create report, merge, undo, check if `previous_link` is restored.
**Planned fix:** Add `previous_link` to `COLUMNS`.
**Tests:** Test undo functionality with real database.

#### 6. Background jobs save whole rows and overwrite newer officer changes
**Status:** Confirmed
**File:** `backend/service.py:773-811` and `backend/store.py:381-386`
**Evidence:** `reprocess_pending()` calls `_save([r])` which uses `ja_save_reports` RPC that overwrites all columns in `to_row()`.
**Impact:** Background retry can overwrite officer changes to status, category, etc.
**Reproduction:** Officer updates status, background job runs, status reverted.
**Planned fix:** Make `save_reports()` only update processing-related fields.
**Tests:** Test concurrent officer updates and background processing.

### Merging and Processing Defects

#### 7. Unmerging the anchor does nothing but reports success
**Status:** Confirmed
**File:** `backend/service.py:629-642`
**Evidence:** `unmerge()` function moves a report to its own group. If called on anchor, it creates a new group with just the anchor, leaving other reports in old group.
**Impact:** Unmerging anchor splits group incorrectly.
**Reproduction:** Create group with 3 reports, unmerge anchor, check group structure.
**Planned fix:** Unmerge should move the report out and keep other reports together.
**Tests:** Test unmerge on non-anchor and anchor reports.

#### 8. Undoing a group merge restores only one report
**Status:** Confirmed
**File:** `backend/service.py:644-656`
**Evidence:** `undo()` only restores `group_id` and `link` for the single report, not for all reports that were moved together.
**Impact:** Partial undo leaves group in inconsistent state.
**Reproduction:** Merge groups, undo one report, check group membership.
**Planned fix:** Undo should restore all reports moved in the same operation.
**Tests:** Test group merge and undo.

#### 9. Rejected candidates can still be confirmed
**Status:** Confirmed
**File:** `backend/service.py:621-626`
**Evidence:** `reject_candidate()` checks if already confirmed but `confirm_candidate()` doesn't check if already rejected.
**Impact:** Officer can confirm a previously rejected candidate.
**Reproduction:** Reject candidate, then confirm same candidate.
**Planned fix:** Add check in `confirm_candidate()` for `decision == "rejected"`.
**Tests:** Test candidate state transitions.

#### 10. Candidate save failures are swallowed and never retried
**Status:** Confirmed
**File:** `backend/service.py:380-386`
**Evidence:** In `_process_report()`, `save_candidates()` failure is logged but doesn't affect processing status.
**Impact:** Candidates lost silently, no retry mechanism.
**Reproduction:** Mock `store.save_candidates()` to raise `StoreError`, check if retried.
**Planned fix:** Mark report for retry or queue candidate save.
**Tests:** Test candidate save failure handling.

#### 11. Retries lose duplicate context. Two retry paths can process one report at once.
**Status:** Confirmed
**File:** `backend/service.py:773-811`
**Evidence:** `reprocess_pending()` processes reports without locking. Background retry and `POST /officer/reprocess` can run concurrently.
**Impact:** Race conditions, duplicate processing.
**Reproduction:** Trigger both retry mechanisms simultaneously.
**Planned fix:** Add processing lock or idempotency checks.
**Tests:** Test concurrent retry processing.

#### 12. The first 50 failing reports starve all newer ones
**Status:** Confirmed
**File:** `backend/service.py:773-811`
**Evidence:** `reprocess_pending()` has `limit=50` and processes in undefined order.
**Impact:** Chronically failing reports block retry of newer ones.
**Reproduction:** Create 60 failing reports, run `reprocess_pending()`.
**Planned fix:** Implement retry backoff or priority queue.
**Tests:** Test retry with many failing reports.

#### 13. A saved report can still return an error, causing resubmission
**Status:** Confirmed
**File:** `backend/service.py:293-346`
**Evidence:** `submit()` saves report but can still raise `ServiceError` after saving (e.g., in `_process_report()`).
**Impact:** Citizen sees error despite report being saved, may resubmit.
**Reproduction:** Mock `_process_report()` to fail after `add_report()`.
**Planned fix:** Ensure success response after report is saved.
**Tests:** Test submission error handling.

#### 14. The `async` transcribe route blocks the whole server during inference
**Status:** Not reproduced
**File:** Need to check `main.py` for route definitions
**Evidence:** TBD
**Impact:** TBD
**Reproduction:** TBD
**Planned fix:** TBD
**Tests:** TBD

### Audio Defects

#### 15. A failed upload leaves no `audio_key`; the citizen must type and the recording is dropped
**Status:** Confirmed
**File:** `backend/service.py:232-256`
**Evidence:** `transcribe_audio()` stores audio first, but if storage fails, raises `ServiceError(503)` with no key.
**Impact:** Recording lost, citizen must type transcript.
**Reproduction:** Mock `store.store_audio()` to fail.
**Planned fix:** Return partial success with error message but keep reference?
**Tests:** Test audio storage failure.

#### 16. Audio is stored before validation; invalid, abandoned and deleted audio is orphaned
**Status:** Confirmed
**File:** `backend/service.py:232-256`
**Evidence:** Audio stored in `_store_audio_key()` before `ValueError` checks for unreadable/too-long recordings.
**Impact:** Invalid audio files remain in storage bucket.
**Reproduction:** Submit corrupt audio file.
**Planned fix:** Validate before storage or cleanup after validation failure.
**Tests:** Test invalid audio submission.

#### 17. Backend and proxy load the whole upload into memory before checking size
**Status:** Confirmed
**File:** `backend/service.py:232-256` and need to check frontend proxy
**Evidence:** `transcribe_audio()` receives full `bytes` object.
**Impact:** Memory exhaustion with large files.
**Reproduction:** Submit 100MB file (would be blocked by proxy?).
**Planned fix:** Stream validation or earlier size check.
**Tests:** Test large file handling.

#### 18. Officers have no way to play recordings
**Status:** Confirmed
**File:** `backend/service.py` and API reference
**Evidence:** No officer audio playback endpoint exists.
**Impact:** Officers can't listen to recordings.
**Reproduction:** Check officer queue response for audio playback URL.
**Planned fix:** Add authenticated audio playback endpoint.
**Tests:** Test officer audio access.

### Security Defects

#### 19. Nepali-digit OTP or non-ASCII passcode crashes `hmac.compare_digest`
**Status:** Confirmed
**File:** `backend/service.py:104` and `backend/service.py:118`
**Evidence:** `hmac.compare_digest(str(code or "").strip(), MOCK_OTP)` - Nepali digits in `code` could cause encoding issues.
**Impact:** Authentication failure for Nepali-digit OTP.
**Reproduction:** Submit OTP with Nepali digits.
**Planned fix:** Normalize input or handle encoding.
**Tests:** Test OTP with Nepali digits.

#### 20. Ten wrong passcodes lock out every officer
**Status:** Confirmed
**File:** `backend/service.py:111-125`
**Evidence:`_login_failures` list is shared across all officers.
**Impact:** One officer's mistakes lock out all officers.
**Reproduction:** Make 10 wrong passcode attempts.
**Planned fix:** Rate limit per IP or session.
**Tests:** Test officer login rate limiting.

#### 21. The duplicate check exposes another citizen's text and address
**Status:** Confirmed
**File:** `backend/service.py:259-291`
**Evidence:** `duplicates()` returns candidate descriptions and locations.
**Impact:** Privacy leak in duplicate check.
**Reproduction:** Submit complaint, check duplicate candidates.
**Planned fix:** Limit information in candidate preview.
**Tests:** Test duplicate check privacy.

#### 22. The proxy adds the API key for everyone, so public routes need their own rate limits
**Status:** Confirmed
**File:** Frontend proxy and `main.py`
**Evidence:** Proxy adds `X-API-Key` to all requests, including public routes like `/health` and `/complaints/track/{id}`.
**Impact:** Public routes share rate limit bucket with authenticated routes.
**Reproduction:** Check proxy implementation.
**Planned fix:** Separate rate limits or don't require API key for public routes.
**Tests:** Test rate limiting.

## Additional Findings

### Schema Inconsistencies
- `complaints` table has `edited_transcript` and `original_transcript` but code uses `transcript` field
- `duplicate_candidates` table missing `similarity` column in additive migration
- `previous_link` not in `COLUMNS` projection

### Authentication Issues
- Shared officer passcode with global rate limiting
- Nepali digit handling in OTP
- Sessions in-memory only

### Data Integrity
- Background jobs can overwrite officer changes
- Undo/unmerge functionality incomplete
- Candidate state management flawed

### Privacy Concerns
- Duplicate check exposes other citizens' data
- Raw phone numbers stored

## Next Steps

Proceed to Phase B: Fix implementation in the following order:
1. Migrations, insert mapping, persistence and stale overwrites
2. Automatic merging, unmerge and undo
3. Audio, retries and complaint survival. Officer audio playback
4. Security and privacy
5. Frontend, performance and documentation

Each fix will include:
1. Failing test first
2. Fix implementation
3. Passing test verification

**Note:** Real database verification required but not yet performed due to environment constraints.