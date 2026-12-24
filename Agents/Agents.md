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
| Backend | FastAPI (Python), in `ai-worker/` |
| Database | Supabase |
| AI inference | Model on a teammate's laptop |
| AI connectivity | Cloudflare Tunnel |
| Location | GPS / map pin + Haversine distance |

Only FastAPI talks to the model. The tunnel URL and all keys live in environment variables. Handle the model being offline: save the complaint, mark it `pending_processing`, and allow a retry.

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
- MVP: the default code is `111111`, accepted only when `OTP_MODE=mock`, checked only in the backend. If the variable is missing, reject the mock code.
- Production: real OTP through an SMS gateway.
- Keep this behind `send_otp(phone)` and `verify_otp(phone, code)`.
- After verification, issue a session token. Take the phone number from the token, never from the request body.
- OTP proves control of a number, not a person's identity.
- No citizenship upload or OCR. That idea was dropped.

## Tracking (required)
- Every complaint/issue gets its own unique, hard-to-guess ID, e.g. `JA-7K3P9Q`. Enforce uniqueness in the database.
- Show the ID clearly after submission.
- Provide a tracking page where a citizen enters an ID and sees status and progress history.
- The tracking page must not expose phone numbers, names, audio or transcripts.
- Logged-in citizens can list their own complaints, in case they lose an ID.
- Default statuses (adjustable): Submitted, Under review, In progress, Resolved, Rejected.

## Duplicates
- Reports merge automatically only when category, distance and similarity all pass (`FORMULAS.md`). Officials can unmerge and undo.
- Only an official can delete a duplicate. Its tracking ID keeps working and its sender still counts as a supporter.
- A merged report keeps its own ID and links to the main issue, so tracking still works.
- Never block a citizen from reporting. A repeat from the same number is a follow-up; a different number adds one supporter.

## Rules
- Always keep the original transcript unchanged.
- Priority must be explainable: store and show the reasons.
- Use Noto Sans Devanagari for Nepali text.
- Keep the citizen flow short and mobile-friendly.
- Use only test data while OTP is mocked.

## Not decided yet
Ask the team before assuming: SMS provider, per-official login. The duplicate thresholds (200 m, 0.72) are starting values that still need testing on real complaints.

## Scope
Build the path from voice complaint to dashboard to tracking first. Add extras only after it works end to end.