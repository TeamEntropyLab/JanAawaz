"""JanAawaz ai-worker: the backend the Next.js frontend talks to.

Run:  uvicorn main:app --host 127.0.0.1 --port 8000      (ONE worker, see store.py)
"""
import hmac
import logging
import threading
import time

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import config
import schemas
from service import Service, ServiceError
from services import asr_svc, embed_svc, translate_svc
from store import MemoryStore, StoreError, SupabaseStore

log = logging.getLogger("ai-worker")

if bool(config.SUPABASE_URL) != bool(config.SUPABASE_SECRET_KEY):
    raise SystemExit("Set BOTH SUPABASE_URL and SUPABASE_SECRET_KEY in ai-worker/.env, or neither.")
if config.SUPABASE_URL:
    try:
        store = SupabaseStore(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY)
    except StoreError as exc:
        raise SystemExit(f"Database not ready: {exc}\nCheck the two SUPABASE values and run: npx supabase db push")
else:
    store = MemoryStore()
    log.warning("No database configured: data is kept in memory and LOST on restart")
service = Service(store, embed_svc.embed, translate=translate_svc.to_english)

if not config.OFFICER_PASSCODE:
    log.warning("OFFICER_PASSCODE is not set. Temporary officer passcode: %s", service.passcode)
if not config.API_KEY:
    log.warning("AI_WORKER_API_KEY is empty: do not expose this service publicly")


def require_api_key(x_api_key: str = Header("")):
    if config.API_KEY and not hmac.compare_digest(x_api_key.encode(), config.API_KEY.encode()):
        raise HTTPException(401, "Invalid or missing X-API-Key")


def citizen(authorization: str = Header("")) -> str:
    return service.authorize(authorization, "citizen")


def officer(authorization: str = Header("")) -> str:
    return service.authorize(authorization, "officer")


app = FastAPI(title="JanAawaz ai-worker", version="0.2.0")
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS,
                   allow_methods=["GET", "POST", "PUT", "DELETE"],
                   allow_headers=["Content-Type", "X-API-Key", "Authorization"])


@app.exception_handler(ServiceError)
def service_error(_request: Request, exc: ServiceError):
    return JSONResponse({"detail": exc.detail}, status_code=exc.status)


@app.exception_handler(StoreError)
def store_error(_request: Request, exc: StoreError):
    log.error("%s", exc)
    return JSONResponse({"detail": "The database is not available. Try again."}, status_code=503)


@app.get("/health")
def health():
    return {"status": "ok", "asr_model": config.ASR_MODEL, "offline_mode": config.OFFLINE_MODE,
            "database": store.name}


api = APIRouter(dependencies=[Depends(require_api_key)])

# ---------------------------------------------------------------- public and citizen


@api.post("/auth/send-otp")
def send_otp(body: schemas.Phone):
    service.send_otp(body.phone)
    return {"ok": True}


@api.post("/auth/verify-otp")
def verify_otp(body: schemas.Verify):
    return service.verify_otp(body.phone, body.code)


@api.get("/stats/public")
def public_stats():
    return service.public_stats()


@api.post("/complaints/transcribe")
async def transcribe(request: Request, _who: str = Depends(citizen)):
    """RAW audio bytes as the body: nothing is spooled to disk and nothing is kept."""
    audio = bytearray()
    async for chunk in request.stream():
        audio.extend(chunk)
        if len(audio) > config.MAX_AUDIO_BYTES:
            raise HTTPException(413, "Recording is too large")
    if not audio:
        raise HTTPException(400, "Empty recording")
    try:
        text = await run_in_threadpool(asr_svc.transcribe, bytes(audio))
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    except Exception as exc:  # log the type only; messages could carry user data
        log.error("transcription failed: %s", type(exc).__name__)
        raise HTTPException(503, "Speech model is not available")
    return {"transcript": text, "original_transcript": text, "pending_processing": not text}


@api.post("/complaints/duplicates")
def duplicates(body: schemas.Draft, _who: str = Depends(citizen)):
    return {"candidates": service.duplicates(body.transcript, body.lat, body.lng)}


@api.post("/complaints")
def create_complaint(body: schemas.Complaint, who: str = Depends(citizen)):
    return service.submit(who, body.model_dump())


@api.get("/complaints/mine")
def my_complaints(who: str = Depends(citizen)):
    return service.mine(who)


@api.get("/complaints/track/{report_id}")
def track(report_id: str):
    return service.track(report_id)


# ---------------------------------------------------------------- officer


@api.post("/officer/login")
def officer_login(body: schemas.Passcode):
    return service.officer_login(body.passcode)


@api.get("/officer/queue", dependencies=[Depends(officer)])
def queue(closed: bool = False):
    return service.queue(closed)


@api.post("/officer/reports/{report_id}/unmerge", dependencies=[Depends(officer)])
def unmerge(report_id: str):
    service.unmerge(report_id)
    return {"ok": True}


@api.delete("/officer/reports/{report_id}", dependencies=[Depends(officer)])
def delete_duplicate(report_id: str):
    service.delete_duplicate(report_id)
    return {"ok": True}


@api.post("/officer/reports/{report_id}/undo", dependencies=[Depends(officer)])
def undo(report_id: str):
    service.undo(report_id)
    return {"ok": True}


@api.post("/officer/groups/{group_id}/merge", dependencies=[Depends(officer)])
def merge(group_id: str, body: schemas.Merge):
    service.merge(group_id, body.target_group_id)
    return {"ok": True}


@api.post("/officer/groups/{group_id}/status", dependencies=[Depends(officer)])
def set_status(group_id: str, body: schemas.Status):
    service.set_status(group_id, body.status, body.note)
    return {"ok": True}


# ---------------------------------------------------------------- urgency keywords
# Changes re-score open reports and return how many changed.


@api.get("/officer/keywords", dependencies=[Depends(officer)])
def list_keywords():
    return service.keywords()


@api.post("/officer/keywords", dependencies=[Depends(officer)])
def add_keyword(body: schemas.Keyword):
    return service.add_keyword(body.word, body.category, body.severity)


@api.put("/officer/keywords/{keyword_id}", dependencies=[Depends(officer)])
def update_keyword(keyword_id: int, body: schemas.Keyword):
    return service.update_keyword(keyword_id, body.word, body.category, body.severity)


@api.delete("/officer/keywords/{keyword_id}", dependencies=[Depends(officer)])
def delete_keyword(keyword_id: int):
    return service.delete_keyword(keyword_id)


app.include_router(api)


def background():
    """Load the models at startup, then translate new reports without delaying citizens."""
    for name, load in (("speech", asr_svc.load), ("embedding", lambda: embed_svc.embed("ready")),
                       ("translation", translate_svc.load)):
        try:
            if name == "speech":
                with asr_svc._lock:
                    load()
            else:
                load()
            log.warning("%s model ready", name)
        except Exception as exc:
            log.error("%s model failed to load: %s", name, type(exc).__name__)
    while True:
        try:
            retried = service.reprocess_pending()
            if not service.translate_pending() and not retried:
                time.sleep(2)
        except Exception as exc:
            log.error("background work failed: %s", type(exc).__name__)
            time.sleep(60)


threading.Thread(target=background, daemon=True).start()
