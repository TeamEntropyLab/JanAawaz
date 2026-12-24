# Environment Variables

Backend variables live in `backend/.env` (copied from `backend/.env.example`). Frontend
server-side variables live in `Frontend/.env.local` (copied from `Frontend/.env.example`).
Never commit `.env` or `.env.local`.

## Backend (`backend/.env`)

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `SUPABASE_URL` | No | empty | Supabase project URL. Leave with the secret key empty to use memory mode. |
| `SUPABASE_SECRET_KEY` | No | empty | Server-side secret/service-role key. Must match `SUPABASE_URL` presence. |
| `AI_WORKER_API_KEY` | Yes (for any route except `/health`) | empty | `X-API-Key` value. Backend fails closed (503) when empty. |
| `OFFICER_PASSCODE` | Recommended | random on each start | Shared officer console passcode. |
| `PHONE_HASH_PEPPER` | Recommended | random on each start | Pepper for the in-memory citizen fallback hash. |
| `OTP_MODE` | Recommended | empty | Set `mock` to enable fixed OTP `111111` (demo only). Other values return 503. |
| `HF_TOKEN` | For gated ASR | empty | Hugging Face token for the ASR model. |
| `ASR_MODEL` | No | `DOAIxILPRL-KU/nepalienglish-codemix-model-small` | Local Whisper ASR model. |
| `TRANSLATE_MODEL` | No | `facebook/nllb-200-distilled-600M` | Local Nepali→English model (CC-BY-NC 4.0, non-commercial). |
| `EMBED_MODEL` | No | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | 384-d embedding model. |
| `DEVICE` | No | `auto` | `auto`, `cpu`, or `cuda`. |
| `OFFLINE_MODE` | No | `false` | `true` forbids model downloads; models must be pre-cached. |
| `CORS_ORIGINS` | No | `http://localhost:3000` | Comma-separated browser origins. |
| `CLUSTER_RADIUS_M` | No | `200` | Candidate distance limit. |
| `SIMILARITY_THRESHOLD` | No | `0.72` | Candidate cosine similarity minimum. |
| `CROWD_STEP` | No | `0.15` | Priority crowd multiplier step. |
| `CROWD_MULTIPLIER_CAP` | No | `2.0` | Priority multiplier cap. |
| `URGENT_SEVERITY` | No | `8` | Severity at/above this is high urgency. |
| `DELAY_DAYS` | No | `7` | Public delayed figure threshold. |

Constants not read from env: `MAX_AUDIO_BYTES` (15 MB), `MAX_AUDIO_SECONDS` (180),
`AUDIO_BUCKET` (`complaint-audio`).

`PORT` is read by `backend/start_tunnel.py` (default `8000`) for both Uvicorn and the tunnel.
`DEMO_OTP` was removed; the mock OTP is fixed at `111111`.

## Frontend (`Frontend/.env.local`)

| Variable | Required | Purpose |
|---|---|---|
| `API_BASE_URL` | Yes | Backend base URL (local or tunnel). Read only by the Next.js server proxy. |
| `AI_WORKER_API_KEY` | Yes | Must match backend `AI_WORKER_API_KEY`. Added by the proxy; never sent to the browser. |
| `NEXT_PUBLIC_TILE_URL` | No | Public map tile server URL. |

Do not add a `NEXT_PUBLIC_` variable for the backend URL, tunnel, or Supabase secret key.

## Notes

- In memory mode there is no persistence: data, sessions, and stored audio are lost on restart.
- `citizens.phone` stores raw phone numbers in Supabase for the MVP; keep phone numbers out of
  public responses and logs.
