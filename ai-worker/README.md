# ai-worker (backend)

FastAPI server, speech/translation/similarity models and database access. It runs on **one** laptop and is shared
through a Cloudflare tunnel.

## Teammates: you do not need Python or any AI model

Get two values privately from whoever is hosting, then:

    cd Frontend
    npm install
    cp .env.example .env.local      # Windows: copy .env.example .env.local

Put `API_BASE_URL` and `AI_WORKER_API_KEY` in `.env.local`, then `npm run dev` and open http://localhost:3000
(officer console: `/officer`). When the host restarts, `API_BASE_URL` changes: update it and restart `npm run dev`.

Demo sign-in: any number starting 98, 97 or 96, code `111111`.

## Tests (no installs needed)

    cd ai-worker
    python -m unittest discover tests

## Before real use
Real SMS codes, per-officer accounts, and testing the similarity threshold on real complaints.
The translation model's licence (CC-BY-NC) does not allow commercial use.
