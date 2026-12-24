# Change log — JanAawaz

## 2026-12-23 — Frontend application built

- **Operator:** Suyog
- **Model:** Buffy (DeepSeek V4.1 Flash Efficient, Freebuff)
- **Scope:** Frontend folder only (plus this log and the run section in README). No backend code was added.

### Summary
- Built the Next.js 15 frontend from scratch in `Frontend/` (React 19, TypeScript, DM Sans + Noto Sans Devanagari, Phosphor Icons).
- Added the landing/login screen with phone → OTP flow, cipher-like phone mask, odometer OTP digits, verification states, and tracking entry.
- Added the citizen dashboard with a complaint progress donut chart (real API data only; loading/empty/error states) and recent reports.
- Added Research ID tracking (`/track`, `/app/track`) with animated character chips and status history.
- Added the voice complaint flow (`/app/report`): microphone recording with real audio-level waveform, transcription states including pending processing, editable transcript, location picker (MapLibre when configured, manual fallback), duplicate candidates with same/different choice and undo, and submission confirmation with Research ID copy.
- Added English/Nepali dictionary (`src/lib/i18n.ts`) with a working language selector stored in `localStorage`.
- Added a same-origin proxy (`/api/proxy/[...path]`) so `API_BASE_URL` stays server-side; documented the expected FastAPI contract in `Frontend/readme.md`.
- Used the existing Nepal emblem for the favicon (`src/app/icon.svg`, `src/app/apple-icon.png`) and header mark.
- Installed and used the `deslopify-ui` skill; reports and screenshots are in `Frontend/out/deslopify-ui/`.

### Verification
- `npm run typecheck` (tsc --noEmit): passed.
- `npm run build` (next build): passed.
- Browser checks with Chrome: login/OTP (success and wrong-code), dashboard, tracking (found, not found), full report flow with fake microphone input, reduced motion, and no horizontal overflow at 320 px and 390 px. A temporary local stub was used for the backend and then removed.

### Notes / open items
- Backend endpoints are assumed and documented; the dashboard shows error/empty states until FastAPI is available.
- Map needs `NEXT_PUBLIC_MAP_STYLE_URL` to be set; otherwise the manual location fallback is used.

## 2026-12-24 — Database schema and Supabase setup

- **Operator:** Bikash Pandeya
- **Model:** Claude Sonnet 5.6
- **Scope:** `Backend/` (database only) and this log. No frontend or backend code.

### Changes
- Added two migrations: initial schema, and staff roles with manager urgency.
- Applied both to the Supabase project; added `.env.example`, `.gitignore` and a README.

### Verification
- SQL rule test passed (status history, transcript protection, manager-only urgency).

### Open items
- Staff login is undecided.
- Schema not yet checked against the contract in `Frontend/readme.md`.