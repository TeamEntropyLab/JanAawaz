"""JanAawaz backend: HTTP API + in-process AI worker.

Run: uvicorn main:app --host 127.0.0.1 --port 8000 (ONE worker; sessions are in memory)
"""
import hmac
import logging
import secrets
import threading
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Request, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

import config
from schemas import Complaint, DemoOfficerLogin, Draft, Keyword, Merge, Passcode, Phone, Status, Verify
from service import Service, ServiceError
from services import asr_svc, embed_svc, translate_svc
from store import MemoryStore, StoreError, SupabaseStore

log = logging.getLogger("janaawaz")

_service: Service | None = None


def _build_store():
    if bool(config.SUPABASE_URL) != bool(config.SUPABASE_SECRET_KEY):
        raise SystemExit("Set BOTH SUPABASE_URL and SUPABASE_SECRET_KEY in backend/.env, or neither.")
    if config.SUPABASE_URL and config.SUPABASE_SECRET_KEY:
        return SupabaseStore(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY)
    log.warning("No database configured: data is kept in memory and LOST on restart")
    return MemoryStore()


def get_service() -> Service:
    global _service
    if _service is None:
        try:
            store = _build_store()
        except StoreError as exc:
            raise ServiceError(503, "The database is not available. Try again.") from exc
        _service = Service(store, transcribe=asr_svc.transcribe, embed=embed_svc.embed,
                           translate=translate_svc.to_english,
                           similar=embed_svc.most_similar)
    return _service


def require_api_key(x_api_key: str | None = Header(default=None, alias="X-API-Key")) -> None:
    """Fail closed: an empty AI_WORKER_API_KEY blocks every protected route."""
    if not config.API_KEY:
        raise HTTPException(status_code=503, detail="The service API key is not configured.")
    if not x_api_key or not hmac.compare_digest(x_api_key, config.API_KEY):
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key.")


def _bearer(authorization: str | None) -> str:
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        if token:
            return token
    raise HTTPException(status_code=401, detail="Sign in again.")


def _citizen(authorization: str | None = Header(default=None)) -> str:
    try:
        return get_service().citizen_session(_bearer(authorization))
    except ServiceError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.detail) from exc


def _officer(authorization: str | None = Header(default=None)) -> None:
    try:
        get_service().officer_session(_bearer(authorization))
    except ServiceError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.detail) from exc


def _officer_view(authorization: str | None = Header(default=None)) -> None:
    try:
        get_service().officer_view_session(_bearer(authorization))
    except ServiceError as exc:
        raise HTTPException(status_code=exc.status, detail=exc.detail) from exc


def _background_loop(stop: threading.Event, service: Service) -> None:
    while not stop.wait(15):
        try:
            service.reprocess_pending()
            service.translate_pending()
        except Exception as exc:  # never kill the retry loop
            log.warning("Background AI retry failed: %s", exc)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if not config.OFFICER_PASSCODE:
        config.OFFICER_PASSCODE = secrets.token_urlsafe(6)
        log.warning("OFFICER_PASSCODE is not set. Temporary officer passcode: %s", config.OFFICER_PASSCODE)
    stop = threading.Event()
    thread = threading.Thread(target=_background_loop, args=(stop, get_service()), daemon=True,
                              name="janaawaz-retry")
    thread.start()
    try:
        yield
    finally:
        stop.set()


app = FastAPI(title="JanAawaz backend", version="0.3.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

router = APIRouter(dependencies=[Depends(require_api_key)])


@app.exception_handler(ServiceError)
async def _service_error(_request: Request, exc: ServiceError):
    return JSONResponse(status_code=exc.status, content={"detail": exc.detail})


@app.exception_handler(StoreError)
async def _store_error(_request: Request, _exc: StoreError):
    return JSONResponse(status_code=503, content={"detail": "The database is not available. Try again."})


@app.get("/health")
def health():
    return {
        "status": "ok",
        "asr_model": config.ASR_MODEL,
        "offline_mode": config.OFFLINE_MODE,
        "database": "supabase" if config.SUPABASE_URL and config.SUPABASE_SECRET_KEY else "memory",
    }


# ------------------------------------------------------------------ authentication
@router.post("/auth/send-otp")
def send_otp(body: Phone):
    return get_service().send_otp(body.phone)


@router.post("/auth/verify-otp")
def verify_otp(body: Verify):
    return get_service().verify_otp(body.phone, body.code)


@router.post("/officer/login")
def officer_login(body: Passcode):
    return get_service().login_officer(body.passcode)


@router.post("/officer/demo-login")
def demo_officer_login(body: DemoOfficerLogin):
    return get_service().login_demo_officer(body.username)


# ------------------------------------------------------------------ public
@router.get("/stats/public")
def public_stats():
    return get_service().public_stats()


@router.get("/complaints/track/{report_id}")
def track(report_id: str):
    return get_service().track(report_id.strip().upper())


# ------------------------------------------------------------------ citizen
@router.post("/complaints/transcribe")
async def transcribe(request: Request, _phone: str = Depends(_citizen)):
    data = await request.body()
    return get_service().transcribe_audio(data, request.headers.get("content-type", ""))


@router.post("/complaints/duplicates")
def duplicate_candidates(body: Draft, _phone: str = Depends(_citizen)):
    transcript = (body.transcript or "").strip()
    if not transcript:
        return {"candidates": []}
    if body.lat is None or body.lng is None:
        raise HTTPException(status_code=422, detail="Choose a location before checking duplicates.")
    return {"candidates": get_service().duplicates(transcript, body.lat, body.lng)}


@router.post("/complaints")
def submit(body: Complaint, phone: str = Depends(_citizen)):
    return get_service().submit(phone, body)

@router.post("/complaints/photos")
async def upload_photo(
    file: UploadFile = File(...),
    phone: str = Depends(_citizen),
):
    data = await file.read(config.MAX_PHOTO_BYTES + 1)
    return get_service().upload_photo(phone, data, file.filename or "", file.content_type or "")

@router.get("/complaints/photos/{photo_id}")
def citizen_photo(photo_id: str, phone: str = Depends(_citizen)):
    result = get_service().citizen_photo(phone, photo_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Photo not found.")
    data, content_type = result
    return Response(content=data, media_type=content_type,
                    headers={"Cache-Control": "private, max-age=300"})


@router.delete("/complaints/photos/{photo_id}")
def delete_draft_photo(photo_id: str, phone: str = Depends(_citizen)):
    return get_service().delete_draft_photo(phone, photo_id)


@router.get("/complaints/mine")
def mine(phone: str = Depends(_citizen)):
    return {"items": get_service().my_complaints(phone)}


# ------------------------------------------------------------------ officer
@router.get("/officer/queue")
def queue(closed: bool = False, _officer: None = Depends(_officer_view)):
    return get_service().queue(closed)

@router.get("/officer/photos/{photo_id}")
def officer_photo(photo_id: str, _officer: None = Depends(_officer_view)):
    result = get_service().officer_photo(photo_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Photo not found.")
    data, content_type = result
    return Response(content=data, media_type=content_type,
                    headers={"Cache-Control": "private, max-age=300"})


@router.post("/officer/reprocess")
def reprocess(_officer: None = Depends(_officer)):
    service = get_service()
    count = service.reprocess_pending()
    translated = service.translate_pending()
    return {"reprocessed": count, "translated": translated}


@router.post("/officer/candidates/{complaint_id}/{candidate_id}/confirm")
def confirm_candidate(complaint_id: str, candidate_id: str, _officer: None = Depends(_officer)):
    return get_service().confirm_candidate(complaint_id, candidate_id)


@router.post("/officer/candidates/{complaint_id}/{candidate_id}/reject")
def reject_candidate(complaint_id: str, candidate_id: str, _officer: None = Depends(_officer)):
    return get_service().reject_candidate(complaint_id, candidate_id)


@router.post("/officer/reports/{report_id}/unmerge")
def unmerge(report_id: str, _officer: None = Depends(_officer)):
    return get_service().unmerge(report_id)


@router.post("/officer/reports/{report_id}/undo")
def undo(report_id: str, _officer: None = Depends(_officer)):
    return get_service().undo(report_id)


@router.delete("/officer/reports/{report_id}")
def delete_report(report_id: str, _officer: None = Depends(_officer)):
    return get_service().delete_report(report_id)


@router.post("/officer/groups/{group_id}/merge")
def merge_groups(group_id: str, body: Merge, _officer: None = Depends(_officer)):
    return get_service().merge_groups(group_id, body.target_group_id)


@router.post("/officer/groups/{group_id}/status")
def set_status(group_id: str, body: Status, _officer: None = Depends(_officer)):
    return get_service().set_status(group_id, body.status, body.note)


@router.get("/officer/categories")
def list_categories(_officer: None = Depends(_officer_view)):
    return get_service().categories()


@router.get("/officer/audit")
def audit_logs(_officer: None = Depends(_officer)):
    return get_service().audit_logs()


@router.get("/officer/keywords")
def list_keywords(_officer: None = Depends(_officer_view)):
    return get_service().list_keywords()


@router.post("/officer/keywords")
def add_keyword(body: Keyword, _officer: None = Depends(_officer)):
    return get_service().add_keyword(body.word, body.category, body.severity)


@router.put("/officer/keywords/{keyword_id}")
def update_keyword(keyword_id: int, body: Keyword, _officer: None = Depends(_officer)):
    return get_service().update_keyword(keyword_id, body.word, body.category, body.severity)


@router.delete("/officer/keywords/{keyword_id}")
def delete_keyword(keyword_id: int, _officer: None = Depends(_officer)):
    return get_service().delete_keyword(keyword_id)


app.include_router(router)
