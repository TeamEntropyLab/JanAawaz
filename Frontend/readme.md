# JanAawaz — Frontend

Next.js 15 (App Router) + React 19 + TypeScript. The frontend talks to the FastAPI backend through a same-origin proxy route, so the backend URL and tunnel stay on the server.

## Run locally

```bash
cd Frontend
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000.

Scripts:

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run typecheck` | Run TypeScript with no emit |

## Environment

| Variable | Where it is read | Purpose |
| --- | --- | --- |
| `API_BASE_URL` | Server (proxy route) | Base URL of the FastAPI backend, e.g. `http://localhost:8000`. Never exposed to the browser. |
| `NEXT_PUBLIC_MAP_STYLE_URL` | Browser | Optional MapLibre style URL hosted by you or a configured provider. If it is empty, the location picker uses the manual address/municipality/ward fallback. |

Do not put tunnel URLs, API keys or secrets in `NEXT_PUBLIC_` variables.

## Routes

| Route | Screen |
| --- | --- |
| `/` | Landing and phone login. Phone → OTP with cipher-masked number and odometer digits. Links to tracking and shows public complaint figures when available. |
| `/track` | Public complaint tracking by Research ID (`?id=JA-XXXXXX` fills and submits). Shared from the login page and `/app/track`. |
| `/app` | Citizen dashboard: report action, complaint progress chart, recent reports. |
| `/app/report` | Voice complaint flow: record → transcript → location → review (with duplicate candidates) → confirmation. |
| `/app/reports` | All complaints submitted from the signed-in phone number. |
| `/app/track` | Tracking inside the signed-in shell. |

`/app/*` needs a session token in `localStorage` (`ja_token`), issued by `POST /auth/verify-otp`. There is no backend in this repository yet, so the dashboard shows its error/empty states until the backend is available.

## Backend contract the frontend expects

All paths are relative to `API_BASE_URL`. The proxy forwards `/api/proxy/*` to the same path on the backend and passes the `Authorization: Bearer <token>` header.

| Method and path | Body | Expected response |
| --- | --- | --- |
| `POST /auth/send-otp` | `{ "phone": "+97798XXXXXXXX" }` | `2xx` on success. `400/422` with a `detail` message for a bad number. |
| `POST /auth/verify-otp` | `{ "phone": "+97798XXXXXXXX", "code": "1111" }` | `{ "token": "...", "phone": "..." }`. Wrong code: `400/401/422`. Expired: `410`. Mock code `1111` is checked only by the backend. |
| `GET /stats/public` | — (public) | `{ "completed": n, "delayed": n, "unaddressed": n, "total": n, "updated_at": "ISO date" }`. `total` may be omitted. |
| `GET /complaints/track/{id}` | — (public, no personal data) | `{ "id": "JA-...", "status": "submitted", "description": "...", "location": "...", "created_at": "ISO", "updated_at": "ISO", "history": [{ "status": "...", "at": "ISO", "note": "..." }] }`. Not found: `404`. |
| `GET /complaints/mine` | — (Bearer) | Array of complaints, or `{ "items": [...] }`. Each: `{ "id", "description", "location", "status", "created_at", "municipality", "ward" }`. |
| `POST /complaints/transcribe` | `multipart/form-data` with `file` (audio) | `{ "transcript": "...", "original_transcript": "...", "pending_processing": false }`. When the model is offline, return `pending_processing: true` or `503`. |
| `POST /complaints/duplicates` | `{ "transcript", "lat", "lng", "municipality", "ward" }` (Bearer) | Array or `{ "candidates": [...] }` of `{ "id", "description", "status", "location", "reason", "similarity" }`. |
| `POST /complaints` | `multipart/form-data`: `transcript`, `original_transcript`, `pending_processing`, `address`, `municipality`, `ward`, `municipality_id`, `ward_id`, `lat`, `lng`, `duplicate_choice` (`same`/`different`), `duplicate_of`, `audio` (optional) | `{ "id": "JA-...", "status": "submitted" \| "pending_processing", "submitted_at": "ISO", "location": "...", "processing_pending": false }`. Must return the real generated Research ID. |
| `GET /locations/municipalities` | — | Array of `{ "id", "name" }` or `{ "items": [...] }`. |
| `GET /locations/wards?municipality_id=...` | — | Array of `{ "id", "name" }` or `{ "items": [...] }`. |
| `GET /locations/search?q=...` | — | Array of `{ "id", "name", "address", "lat", "lng" }`. |

Status values the UI understands: `submitted`, `pending_processing`, `under_review`, `in_progress`, `resolved`, `rejected`.

The frontend never merges reports. Duplicate candidates come only from the backend, and the citizen's choice is sent with the submission. Audio stays in memory until transcription succeeds or the complaint is submitted; there is no audio playback anywhere.

## Design system

- Tokens live in `src/app/globals.css`: warm paper background, charcoal ink `#252B32`, one teal accent `#0C6E65`, status colors only for real status.
- Fonts: DM Sans (Latin) and Noto Sans Devanagari (Nepali), loaded through `next/font`. Mixed-language text falls back to Devanagari per glyph.
- Icons: Phosphor Icons only. No emoji as UI icons.
- Animation: CSS transitions, 160–300 ms. `prefers-reduced-motion` disables all non-essential motion, including the cipher scramble, odometer, waveform pulse and chart transitions.
- The Nepal emblem (`Assets/Emblem_of_Nepal.svg`) is used as the favicon (`src/app/icon.svg`) and header mark (`public/brand/emblem.svg`), with its aspect ratio kept.
- Language is stored in `localStorage` (`ja_lang`). All visible copy is in `src/lib/i18n.ts` (English and Nepali).

## Accessibility

- Semantic landmarks, skip link, labelled inputs, `aria-live` status messages, visible focus states.
- OTP uses one real text input (`type="text"`, `inputmode="numeric"`, `autocomplete="one-time-code"`, `maxlength="6"`); the six slots and digit roll are visual only.
- The progress chart has a text alternative, legend controls with keyboard focus, and a textual note about scope.
- Touch targets are at least 44 px for primary actions.

## Project notes

- `Frontend/Assets/` holds source assets. The emblem is copied to `public/brand/emblem.svg` and `src/app/icon.svg`.
- No backend exists in this repository yet. Do not hardcode fake statistics or fake submission IDs in the frontend.
