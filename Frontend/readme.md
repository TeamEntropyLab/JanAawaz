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

See `.env.example`. `API_BASE_URL` and `AI_WORKER_API_KEY` are server-side; `NEXT_PUBLIC_TILE_URL` is optional.

## Backend

The backend is `../backend`. Routes are listed in `backend/main.py`; setup is in `../backend/README.md` and `../DEPLOYMENT.md`.
`/officer` is the officer console. Its hackathon demo login accepts any non-empty display
username and grants read-only dashboard access; it is not real officer authentication. The
backend's existing passcode endpoint is separate. The location step uses Leaflet and is limited to Nepal.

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
- Data is stored in Supabase by the backend (`backend/store.py`).
- The report flow includes an optional photo step (camera with gallery fallback, 3-photo
  maximum). Photos are compressed in the browser and uploaded through FastAPI; failed uploads
  do not block complaint submission. The officer issue view shows photo counts and
  authenticated thumbnails in expanded reports and duplicate comparisons.
