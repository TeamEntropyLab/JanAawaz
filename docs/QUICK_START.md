# Quick Reference

## Setup

Terminal 1 — backend:

```bash
cd JanAawaz/backend
python -m venv .venv
# activate: Windows .venv\Scripts\activate  |  macOS/Linux source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env    # Windows: copy .env.example .env
# Set AI_WORKER_API_KEY, OFFICER_PASSCODE, PHONE_HASH_PEPPER, OTP_MODE=mock
uvicorn main:app --host 127.0.0.1 --port 8000
```

Terminal 2 — frontend:

```bash
cd JanAawaz/Frontend
npm install
cp .env.example .env.local   # Windows: copy .env.example .env.local
# Set API_BASE_URL=http://localhost:8000 and the same AI_WORKER_API_KEY
npm run dev
```

Open `http://localhost:3000`.

## Test login

- Citizen: any valid 10-digit Nepali number (`98...`, `97...`, `96...`), OTP `111111`
  (works in `OTP_MODE=mock` with no prior send-OTP call; demo only, not production auth).
- Officer: `http://localhost:3000/officer`, passcode from `OFFICER_PASSCODE` (or the
  temporary value printed in backend logs).

## Checks

```bash
curl http://localhost:8000/health
cd backend && python -m unittest discover tests
cd Frontend && npm run typecheck && npm run build
```

## Key behaviour

- AI suggests duplicate candidates only. It never merges. Officers confirm/reject merges and
  can undo. Each report keeps its own Research ID.
- Audio is stored privately before transcription. Complaints survive AI failures and are
  retried in the background or with the officer "Retry pending AI work" button.
- Public tracking activity time uses status history, not internal row updates.

Full guide: [`DEPLOYMENT.md`](../DEPLOYMENT.md).
