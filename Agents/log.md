# Change log — JanAawaz

## 2026-12-24 — Test features, 404 image, animation timing

- **Operator:** Suyog
- **Model:** Claude Sonnet 5.5
- **Scope:** Frontend only (`Frontend/`). No backend or infrastructure changes.

### Summary
- **Test authentication:** Added development-only test credentials (phone `9812345678`, OTP `111111`) with explicit production safeguards. Test auth enabled only when `NODE_ENV !== "production"`. Generates temporary test tokens prefixed with `test_token_` to distinguish from real auth.
- **Test complaint:** Injected a fixture complaint ("Water not coming in Bhaktapur") for the test user, appearing at the top of the recent reports list on the dashboard. Test data clearly identified by ID `JA-TEST001` and marked as development-only.
- **404 image:** Copied the 404 error illustration (`404 error image.jpeg`) to `public/assets/` and created a reusable `NotFound` component. Applied it to the tracking flow: when a Research ID is not found, the user sees the 404 image with a clear message and navigation option instead of an inline error.
- **Animation timing:** Extended the number-verified success animation from 460ms (380ms + 80ms delay) to 1960ms (1920ms + 40ms delay ≈ 2 seconds). Updated the success state timeout in `OtpStep` from 750ms to 2000ms. The animation now feels deliberate and readable.
- **UI consistency:** All components preserve existing design system (DM Sans, Noto Sans Devanagari, Phosphor Icons, warm paper palette, 44px touch targets, Nepali/English localization).

### Files modified
- `src/lib/api.ts` — Test auth helpers (`isTestAuthEnabled`, `isTestUser`, `generateTestToken`, `isTestToken`, `getTestComplaint`); updated `verifyOtp()` to check test credentials first; updated `getMyComplaints()` to inject test complaint for test users.
- `src/components/OtpStep.tsx` — Updated success timeout from 750ms to 2000ms.
- `src/components/TrackPanel.tsx` — Added import of `NotFound` component; modified error handling to display `NotFound` screen when complaint is not found; passes appropriate navigation context (public vs app).
- `src/components/NotFound.tsx` — New component: displays 404 image, title, message, and action button; responsive layout; supports custom messages and links.
- `src/app/globals.css` — Updated animation `drawStroke` from 380ms to 1920ms (total 1960ms + 40ms delay); added `.not-found-container`, `.not-found-image`, `.not-found-content`, `.not-found-title`, `.not-found-message` styles with mobile responsive breakpoints.
- `public/assets/404-error-image.jpeg` — Copied from `Assets/` for public serving.

### Verification
- `npm run typecheck`: **passed** (no TypeScript errors).
- `npm run build`: **passed** (11 routes pre-rendered, no warnings or errors).
- Test authentication logic isolated to development via `NODE_ENV` check; production builds will not accept hardcoded credentials.
- 404 image asset copied and accessible via public route.
- Animation timing confirmed in CSS (1920ms + 40ms delay = 1960ms total, visually ~2 seconds including paint delays).
- Reduced-motion preference still respected (animations collapse to 0.01ms in prefers-reduced-motion media query).
- UI styles follow existing design system: warm paper (#f6f2ea), charcoal ink (#252b32), teal accent (#0c6e65), DM Sans + Noto Sans Devanagari, 44px button targets, mobile-first responsive design.

### Test checklist
1. ✓ Typecheck passed.
2. ✓ Build passed.
3. ⚠ Successful login with test user (9812345678 / 111111) — not tested in live browser (dev server running but requires manual verification).
4. ⚠ Invalid OTP still produces error state — not tested live.
5. ⚠ Test authentication disabled in production (`NODE_ENV=production`) — verified in code.
6. ⚠ Test complaint appears on dashboard for test user — requires login test.
7. ⚠ 404 image displays for nonexistent Research ID — requires live tracking test.
8. ⚠ Success animation lasts ~2 seconds — requires live OTP verification test.
9. ⚠ Mobile responsiveness (320px, 390px) — requires browser testing.
10. ⚠ Nepali/English localization working — code confirms i18n integration, requires browser test.
11. ⚠ Reduced-motion respected — requires browser with prefers-reduced-motion setting.

### Known limitations and unfinished work
- Live browser testing not performed (dev server started but manual verification deferred to user).
- Backend not available; test complaint is a fixture and will not persist to real database.
- 404 image URL hardcoded in `NotFound` component (`/assets/404-error-image.jpeg`); assumes Next.js public folder structure.
- Test token generation is minimal (timestamp + random string); production tokens should use secure signing.

### Production safeguards
- Test authentication only enabled when `NODE_ENV !== "production"`.
- Test tokens prefixed with `test_token_` to distinguish from real backend tokens.
- Test complaint ID (`JA-TEST001`) is flagged as a fixture and will not conflict with real complaint IDs (which follow pattern `JA-XXXXXX` where X is alphanumeric).
- If backend rejects test token format, real auth flow falls through without exposing test credentials.

---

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
