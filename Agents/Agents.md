# AGENTS.md — JanAawaz

Team Entropy Lab · Hack-A-Week 2027 · E-Governance

## What this is
JanAawaz is a grievance-processing layer that makes citizen complaints easier to submit, organize and resolve. It is designed to integrate with Nepal's Hello Sarkar, not replace it. It is not just another complaint portal: the value is in what happens **after** submission.

Do not claim or imply a working Hello Sarkar integration unless one has actually been built.

## Before and after every task
- Read this file, the README and any docs before writing code.
- Update the docs at the end of the task if behaviour, setup or schema changed.
- Update log.md where log every changes you've made along with the name of the model and the operator of model (as in the user who prmpted you; ask the user for irl name if you nodnt have it)

## Stack
| Part | Choice |
|---|---|
| Frontend | Next.js |
| Backend | FastAPI (Python), in `backend/` (also the AI worker) |
| Database | Supabase (PostgreSQL + REST/RPC + private Storage) |
| AI inference | Models inside the backend process on a teammate's laptop |
| AI connectivity | Cloudflare Tunnel to FastAPI |
| Location | GPS / map pin + Haversine distance |

Only the FastAPI backend talks to the models and Supabase. The tunnel URL and all keys live in
server-side environment variables. Handle the model being offline: store the audio in the
private `complaint-audio` bucket, save the complaint with `processing_status`
`pending_processing` or `failed`, keep it visible to officers, and retry in the background
(or via `POST /officer/reprocess`).

## Core flow
1. Citizen records a voice complaint (Nepali or mixed Nepali-English).
2. Citizen verifies a phone number by OTP. No account or password.
3. Audio is transcribed.
4. System produces structured complaint data and English keywords.
5. Location is set by GPS or map pin, with municipality and ward.
6. Possible duplicates are found by keywords and distance.
7. Complaint is prioritized by urgency signals.
8. Officials see an organized dashboard.
9. Citizen tracks progress by complaint ID.

## OTP login
- MVP: the fixed code `111111` works for every valid Nepali number (`^9[678]\d{8}$`, normalised to `+977...`) only when `OTP_MODE=mock`. It needs no prior `/auth/send-otp` call and never expires. It is a development/demo mechanism, **not production authentication**.
- Any other `OTP_MODE` returns 503 because no SMS provider is implemented.
- Keep auth behind `send_otp(phone)` and `verify_otp(phone, code)`. Use constant-time comparison.
- After verification, issue a session token (12 hours, held in memory; lost on backend restart). Take the phone number from the token, never from the request body.
- OTP proves control of a number, not a person's identity.
- No citizenship upload or OCR. That idea was dropped.

## Tracking (required)
- Every complaint/issue gets its own unique, hard-to-guess ID, e.g. `JA-7K3P9Q`. Enforce uniqueness in the database.
- Show the ID clearly after submission, even when AI processing is still pending.
- Provide a tracking page where a citizen enters an ID and sees status and progress history.
- Public activity time comes from the latest `status_history.created_at`, never from `complaints.updated_at` (row updates include internal AI work).
- The tracking page must not expose phone numbers, names, audio paths or transcripts.
- Logged-in citizens can list their own complaints, in case they lose an ID.
- Default statuses (adjustable): Submitted, Under review, In progress, Resolved, Rejected. AI `processing_status` is separate.

## Duplicates
- Reports are merged automatically only when all hard gates pass and `merge_score >= 0.78`; 0.62-0.78 is flagged for an officer (`FORMULAS.md`). Sensitive categories are never auto-merged. Every move is audited and reversible.
- The candidate, its similarity/distance and the citizen's same/different answer are saved to `duplicate_candidates`. The citizen answer is only a signal for officers.
- Only an authenticated officer can confirm a merge; an officer can reject a candidate and undo a confirmed merge. Rejecting or citizen confirmation merges nothing.
- Reports are never blocked from submission. Each report keeps its own tracking ID and original transcript even when merged; the merged report links to the old main issue.
- Only an official can delete a duplicate after an official merge. Its tracking ID keeps working and its sender still counts as a supporter.
- A repeat from the same number is a follow-up; a different number adds one supporter once merged.

## Rules
- Always keep the original transcript unchanged.
- Priority must be explainable: store and show the reasons.
- Use Noto Sans Devanagari for Nepali text.
- Keep the citizen flow short and mobile-friendly.
- Use only test data while OTP is mocked.
- Complaint photos are optional. The citizen flow must still submit when a photo upload fails.
- Maximum 3 photos per report. Accept JPEG, PNG and WebP only; re-encode server-side and strip EXIF/GPS metadata.
- Upload photos only through FastAPI to the private `complaint-photos` Supabase bucket. Never accept a storage key or photo path from the client.
- Photo metadata belongs to the individual report, not the merged issue. Draft uploads are owned by the authenticated citizen until bound by submission.
- Public tracking and public APIs must never return photo IDs, URLs, storage keys or image bytes.
- Authenticated staff receive photo bytes only through backend officer-photo routes. Staff dashboards show photo counts and grouped, clickable thumbnails.
- Merge, confirm, unmerge and undo never move or delete photos. Delete-duplicate deletes only that duplicate report's photos and its storage objects.
- Photo retention is unresolved by default: keep photos until their report is deleted or the duplicate-delete policy removes them. Orphaned draft uploads require cleanup/documentation.

## Not decided yet
Ask the team before assuming: SMS provider, per-official login, audio retention period, phone hashing, seed data. The duplicate thresholds (200 m, 0.72) are starting values that still need testing on real complaints.

## Security notes
- `AI_WORKER_API_KEY` is required for every route except `/health`; the backend fails closed if it is empty.
- `SUPABASE_SECRET_KEY` is server-side only. Never use `NEXT_PUBLIC_` for backend secrets.
- `citizens.phone` stores raw phone numbers for the MVP; never return them in public responses.
- Officer auth uses the shared `OFFICER_PASSCODE` for now.
- Supabase migrations must not be applied to the hosted project without owner authorization.
- NLLB translation is CC-BY-NC 4.0 (non-commercial use only).

## Scope
Build the path from voice complaint to dashboard to tracking first. Add extras only after it works end to end.