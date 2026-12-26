"""Data storage. service.py talks to data only through these methods.

SupabaseStore  used when SUPABASE_URL and SUPABASE_SECRET_KEY are set.
               Tables: backend/supabase/migrations/
MemoryStore    used otherwise (and by the tests). Everything is lost on restart.
               Audio bytes stored by MemoryStore are also lost on restart.

Run ONE uvicorn worker: login sessions are held in memory.
"""
import itertools
import json
import re
import secrets
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Optional

import config


@dataclass
class Report:
    id: str
    reporter_hash: str  # who sent it (database: citizens.id). Never the phone number.
    transcript: str
    original_transcript: str
    lat: float
    lng: float
    address: str
    municipality: str
    ward: str
    embedding: Optional[list[float]]
    category: str
    severity: int
    matched: list[dict]
    needs_review: bool
    status: str
    processing_status: str
    created_at: datetime
    updated_at: datetime
    group_id: str
    previous_group_id: Optional[str] = None  # set by merge/unmerge, used by undo
    previous_link: Optional[str] = None      # link before the last move, used by undo
    link: str = "new"  # new | officer_merged | officer_unmerged (+ legacy auto/citizen)
    history: list[dict] = field(default_factory=list)
    text_en: str = ""  # English translation, filled in the background
    declined_group: str = ""  # issue the citizen said is NOT the same
    note: str = ""  # public note waiting to be saved with the next status change
    audio_path: str = ""  # path inside the private storage bucket
    location_source: str = "map_pin"  # gps | map_pin
    base_severity: int = 3
    modifiers: list[dict] = field(default_factory=list)  # bonuses that add up to severity
    possible_duplicate_of: Optional[str] = None  # cluster (group) id awaiting officer review
    duplicate_score: Optional[float] = None
    scoring_breakdown: dict = field(default_factory=dict)

    @property
    def pending_processing(self) -> bool:
        return self.processing_status != "processed"

    @pending_processing.setter
    def pending_processing(self, value: bool) -> None:
        self.processing_status = "pending_processing" if value else "processed"


@dataclass
class Deleted:
    """What remains of a deleted duplicate."""

    id: str
    main_id: str
    reporter_hash: str
    created_at: datetime


@dataclass
class Photo:
    id: str
    complaint_id: Optional[str]
    citizen_id: str
    storage_key: str
    content_type: str
    size_bytes: int
    created_at: datetime


@dataclass
class StaffAccount:
    """Staff member account with authentication credentials."""
    id: str
    full_name: str
    role: str  # 'operator' | 'manager'
    active: bool
    username: Optional[str]
    password_hash: Optional[str]
    password_set_at: Optional[datetime]
    password_updated_at: Optional[datetime]
    created_at: datetime


class StoreError(Exception):
    """The database could not be reached or refused the request."""


def seed_rows() -> list[dict]:
    with open(config.DATA_DIR / "categories.json", encoding="utf-8") as f:
        return [{"word": word, "category": category, "severity": severity}
                for category, spec in json.load(f)["categories"].items()
                for word, severity in spec["keywords"].items()]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class MemoryStore:
    name = "memory"

    def __init__(self):
        self._reports: dict[str, Report] = {}
        self._deleted: dict[str, Deleted] = {}
        self._keywords: dict[int, dict] = {}
        self._audit: list[dict] = []
        self._audit_logs: list[dict] = []
        self._candidates: dict[tuple[str, str], dict] = {}
        self._audio: dict[str, bytes] = {}
        self._photos: dict[str, Photo] = {}
        self._photo_bytes: dict[str, bytes] = {}
        self._ids = itertools.count(1)
        for row in seed_rows():
            self.add_keyword(**row)

    def citizen_id(self, phone: str, fallback: str) -> str:
        return fallback  # memory keeps only the keyed hash of the phone number

    # ------------------------------------------------------------ keywords
    def list_keywords(self) -> list[dict]:
        return [dict(k) for k in self._keywords.values()]

    def add_keyword(self, word: str, category: str, severity: int) -> dict:
        key = next(self._ids)
        self._keywords[key] = {"id": key, "word": word, "category": category, "severity": severity}
        return dict(self._keywords[key])

    def update_keyword(self, key: int, word: str, category: str, severity: int) -> Optional[dict]:
        if key not in self._keywords:
            return None
        self._keywords[key] = {"id": key, "word": word, "category": category, "severity": severity}
        return dict(self._keywords[key])

    def delete_keyword(self, key: int) -> bool:
        return self._keywords.pop(key, None) is not None

    def add_audit(self, entry: dict) -> None:
        self._audit.append(entry)

    def add_audit_log(self, entry: dict) -> None:
        self._audit_logs.append(entry)

    def list_audit_logs(self, limit: int = 200) -> list[dict]:
        return list(reversed(self._audit_logs))[:limit]

    # ------------------------------------------------------------ reports
    def add_report(self, report: Report) -> None:
        self._reports[report.id] = report

    def get_report(self, report_id: str) -> Optional[Report]:
        return self._reports.get(report_id)

    def list_reports(self) -> list[Report]:
        return list(self._reports.values())

    def save_reports(self, reports: list[Report]) -> None:
        for report in reports:
            report.note = ""
            self._reports[report.id] = report

    def next_untranslated(self, skip: set) -> Optional[Report]:
        return next((r for r in self._reports.values()
                     if r.transcript and r.processing_status == "processed"
                     and not r.text_en and r.id not in skip), None)

    def pending_processing_reports(self) -> list[Report]:
        return [r for r in self._reports.values() if r.processing_status != "processed"]

    def pending_embeddings(self) -> list[Report]:
        return [r for r in self._reports.values() if r.embedding is None]

    # ------------------------------------------------------------ duplicate candidates
    def save_candidates(self, complaint_id: str, candidates: list[dict]) -> None:
        for candidate in candidates:
            candidate_id = candidate["id"]
            if candidate_id == complaint_id:
                continue
            key = (complaint_id, candidate_id)
            existing = self._candidates.get(key)
            choice = candidate.get("citizen_choice")
            if existing:
                existing["similarity"] = candidate.get("similarity")
                existing["distance_m"] = candidate.get("distance_m")
                if choice in ("same", "different"):
                    existing["citizen_choice"] = choice
                continue
            self._candidates[key] = {
                "complaint_id": complaint_id,
                "candidate_id": candidate_id,
                "similarity": candidate.get("similarity"),
                "distance_m": candidate.get("distance_m"),
                "citizen_choice": choice if choice in ("same", "different") else None,
                "decision": "pending",
                "created_at": _utcnow(),
                "decided_at": None,
            }

    def list_candidates(self, complaint_id: Optional[str] = None) -> list[dict]:
        rows = [dict(c) for c in self._candidates.values()
                if complaint_id is None or c["complaint_id"] == complaint_id]
        return sorted(rows, key=lambda c: (c["complaint_id"], c["candidate_id"]))

    def decide_candidate(self, complaint_id: str, candidate_id: str, decision: str) -> bool:
        row = self._candidates.get((complaint_id, candidate_id))
        if not row:
            return False
        row["decision"] = decision
        row["decided_at"] = None if decision == "pending" else _utcnow()
        return True

    def reset_confirmed_candidates(self, report_id: str) -> None:
        for row in self._candidates.values():
            if (row["complaint_id"] == report_id or row["candidate_id"] == report_id) \
                    and row["decision"] == "confirmed":
                row["decision"] = "pending"
                row["decided_at"] = None

    # ------------------------------------------------------------ audio (private)
    def store_audio(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        self._audio[key] = data
        return key

    def get_audio(self, key: str) -> Optional[bytes]:
        return self._audio.get(key)

    # ------------------------------------------------------------ photos (private)
    def store_photo(self, photo_id: str, citizen_id: str, key: str, data: bytes,
                    content_type: str = "application/octet-stream", complaint_id: Optional[str] = None,
                    size_bytes: int = 0) -> str:
        self._photos[photo_id] = Photo(
            id=photo_id,
            complaint_id=complaint_id,
            citizen_id=citizen_id,
            storage_key=key,
            content_type=content_type,
            size_bytes=size_bytes,
            created_at=_utcnow(),
        )
        self._photo_bytes[key] = data
        return photo_id

    def get_photo(self, photo_id: str) -> Optional[Photo]:
        return self._photos.get(photo_id)

    def get_photo_bytes(self, key: str) -> Optional[bytes]:
        return self._photo_bytes.get(key)

    def bind_photos(self, photo_ids: list[str], citizen_id: str, complaint_id: str) -> list[dict]:
        bound = []
        for photo_id in photo_ids:
            photo = self._photos.get(photo_id)
            if photo and photo.citizen_id == citizen_id and photo.complaint_id is None:
                photo.complaint_id = complaint_id
                bound.append({"id": photo.id, "storage_key": photo.storage_key,
                              "content_type": photo.content_type, "size_bytes": photo.size_bytes})
        return bound

    def list_photos(self, complaint_id: str) -> list[dict]:
        return [
            {"id": photo.id, "storage_key": photo.storage_key,
             "content_type": photo.content_type, "size_bytes": photo.size_bytes}
            for photo in sorted(self._photos.values(), key=lambda p: p.created_at)
            if photo.complaint_id == complaint_id
        ]

    def delete_photo(self, photo_id: str) -> bool:
        photo = self._photos.pop(photo_id, None)
        if photo:
            self._photo_bytes.pop(photo.storage_key, None)
        return photo is not None

    def delete_photos_for_report(self, complaint_id: str) -> int:
        photo_ids = [p.id for p in self._photos.values() if p.complaint_id == complaint_id]
        for photo_id in photo_ids:
            self.delete_photo(photo_id)
        return len(photo_ids)

    # ------------------------------------------------------------ deleted duplicates
    def delete_report(self, report: Report, main: Report) -> None:
        for gone in self._deleted.values():
            if gone.main_id == report.id:
                gone.main_id = main.id
        self._deleted[report.id] = Deleted(report.id, main.id, report.reporter_hash, report.created_at)
        self.delete_photos_for_report(report.id)
        del self._reports[report.id]

    def get_deleted(self, report_id: str) -> Optional[Deleted]:
        return self._deleted.get(report_id)

    def list_deleted(self) -> list[Deleted]:
        return list(self._deleted.values())


# ================================================================ Supabase

PAGE = 500  # Supabase returns at most 1000 rows per request

COLUMNS = ("tracking_id,citizen_id,edited_transcript,original_transcript,latitude,longitude,address,"
           "municipality,ward,embedding,category,severity,matched,needs_review,status,processing_status,"
           "created_at,group_id,previous_group_id,previous_link,declined_group,link_type,text_en,audio_path,"
           "location_source,base_severity,modifiers,possible_duplicate_of,duplicate_score,scoring_breakdown,"
           "status_history(status,public_note,created_at)")


def parse_time(value: str) -> datetime:
    # Python 3.10 only reads 3 or 6 decimal places; Postgres trims trailing zeros.
    value = value.replace("Z", "+00:00")
    value = re.sub(r"\.(\d+)", lambda m: "." + m.group(1)[:6].ljust(6, "0"), value)
    return datetime.fromisoformat(value).astimezone(timezone.utc)


def to_report(row: dict) -> Report:
    history = []
    for h in row.get("status_history") or []:
        entry = {"status": h["status"], "at": parse_time(h["created_at"]).isoformat().replace("+00:00", "Z")}
        if h.get("public_note"):
            entry["note"] = h["public_note"]
        history.append(entry)
    processing = row.get("processing_status") or "processed"
    created = parse_time(row["created_at"])
    return Report(
        id=row["tracking_id"], reporter_hash=row["citizen_id"],
        transcript=row.get("edited_transcript") or row.get("original_transcript") or "",
        original_transcript=row.get("original_transcript") or "",
        lat=row["latitude"], lng=row["longitude"], address=row.get("address") or "",
        municipality=row.get("municipality") or "", ward="" if row.get("ward") is None else str(row["ward"]),
        embedding=row.get("embedding"), category=row.get("category") or "other",
        severity=row.get("severity") if row.get("severity") is not None else 3,
        matched=row.get("matched") or [], needs_review=bool(row.get("needs_review")),
        status=row.get("status") or "submitted",
        processing_status=processing, created_at=created,
        updated_at=parse_time(row["status_history"][-1]["created_at"]) if history else created,
        group_id=row["group_id"], previous_group_id=row.get("previous_group_id"),
        previous_link=row.get("previous_link"), link=row.get("link_type") or "new",
        history=history, text_en=row.get("text_en") or "", declined_group=row.get("declined_group") or "",
        audio_path=row.get("audio_path") or "",
        location_source=row.get("location_source") or "map_pin",
        base_severity=row.get("base_severity") or row.get("severity") or 3,
        modifiers=row.get("modifiers") or [], possible_duplicate_of=row.get("possible_duplicate_of"),
        duplicate_score=row.get("duplicate_score"), scoring_breakdown=row.get("scoring_breakdown") or {},
    )


def to_row(r: Report) -> dict:
    """Columns that may change after a report is created."""
    return {
        "tracking_id": r.id,
        "status": "submitted" if r.status == "pending_processing" else r.status,
        "processing_status": r.processing_status,
        "group_id": r.group_id, "previous_group_id": r.previous_group_id, "previous_link": r.previous_link,
        "link_type": r.link, "category": r.category, "severity": r.severity, "matched": r.matched,
        "needs_review": r.needs_review, "text_en": r.text_en, "embedding": r.embedding,
        "edited_transcript": r.transcript, "original_transcript": r.original_transcript or None,
        "location_source": r.location_source, "base_severity": r.base_severity, "modifiers": r.modifiers,
        "possible_duplicate_of": r.possible_duplicate_of, "duplicate_score": r.duplicate_score,
        "scoring_breakdown": r.scoring_breakdown,
    }


def ward_number(ward: str) -> Optional[int]:
    return int(ward) if ward.isascii() and ward.isdigit() and 0 < int(ward) < 1000 else None


class SupabaseStore:
    name = "supabase"

    def __init__(self, url: str, key: str, client=None):
        import httpx

        self._errors = httpx.HTTPError
        headers = {"apikey": key}
        if not key.startswith("sb_"):  # legacy service_role JWT. New sb_secret_ keys are not JWTs.
            headers["Authorization"] = f"Bearer {key}"
        self._root = url.rstrip("/")
        self._http = client or httpx.Client(timeout=20)
        self._base = self._root + "/rest/v1/"
        self._headers = headers
        self._seed_if_empty()

    def _call(self, method: str, path: str, params=None, body=None, prefer: str = ""):
        headers = dict(self._headers)
        if prefer:
            headers["Prefer"] = prefer
        try:
            response = self._http.request(method, self._base + path, params=params, json=body, headers=headers)
        except self._errors as exc:
            raise StoreError(f"cannot reach the database ({type(exc).__name__})") from exc
        if response.status_code >= 300:
            try:
                error = response.json()
                detail = f"{error.get('code', '')} {error.get('message', '')}".strip()
            except ValueError:
                detail = ""
            raise StoreError(f"database request failed: HTTP {response.status_code} on {path} {detail}")
        return response.json() if response.content else None

    def _all(self, table: str, params: dict) -> list[dict]:
        rows = []
        while True:
            page = self._call("GET", table, {**params, "limit": PAGE, "offset": len(rows)})
            rows += page
            if len(page) < PAGE:
                return rows

    def _seed_if_empty(self):
        if not self._call("GET", "urgency_keywords", {"select": "id", "limit": 1}):
            self._call("POST", "urgency_keywords", body=seed_rows())

    def citizen_id(self, phone: str, fallback: str) -> str:
        rows = self._call("POST", "citizens", {"on_conflict": "phone", "select": "id"}, {"phone": phone},
                          prefer="resolution=merge-duplicates,return=representation")
        return rows[0]["id"]

    # ------------------------------------------------------------ keywords
    def list_keywords(self) -> list[dict]:
        return self._all("urgency_keywords", {"select": "id,word,category,severity", "order": "id"})

    def add_keyword(self, word: str, category: str, severity: int) -> dict:
        rows = self._call("POST", "urgency_keywords", {"select": "id,word,category,severity"},
                          {"word": word, "category": category, "severity": severity},
                          prefer="return=representation")
        return rows[0]

    def update_keyword(self, key: int, word: str, category: str, severity: int) -> Optional[dict]:
        rows = self._call("PATCH", "urgency_keywords",
                          {"id": f"eq.{int(key)}", "select": "id,word,category,severity"},
                          {"word": word, "category": category, "severity": severity},
                          prefer="return=representation")
        return rows[0] if rows else None

    def delete_keyword(self, key: int) -> bool:
        return bool(self._call("DELETE", "urgency_keywords", {"id": f"eq.{int(key)}", "select": "id"},
                               prefer="return=representation"))

    def add_audit(self, entry: dict) -> None:
        detail = {k: v for k, v in entry.items() if k not in ("at", "action")}
        self._call("POST", "keyword_audit", body={"at": entry["at"], "action": entry["action"], "detail": detail})

    def add_audit_log(self, entry: dict) -> None:
        self._call("POST", "audit_logs", body=entry)

    def list_audit_logs(self, limit: int = 200) -> list[dict]:
        return self._call("GET", "audit_logs", {"select": "at,actor,action,report_id,cluster_id,detail",
                                                "order": "id.desc", "limit": limit}) or []

    # ------------------------------------------------------------ reports
    def _reports(self, extra: dict) -> list[Report]:
        params = {"select": COLUMNS, "order": "created_at,tracking_id", "status_history.order": "id",
                  **extra}
        return [to_report(row) for row in self._all("complaints", params)]

    def add_report(self, report: Report) -> None:
        self._call("POST", "complaints", body={
            **to_row(report), "citizen_id": report.reporter_hash,
            "original_transcript": report.original_transcript or None,
            "edited_transcript": report.transcript,
            "latitude": report.lat, "longitude": report.lng, "address": report.address,
            "municipality": report.municipality, "ward": ward_number(report.ward),
            "declined_group": report.declined_group, "created_at": report.created_at.isoformat(),
            "audio_path": report.audio_path or None,
            "priority_score": report.severity, "priority_reasons": report.matched,
            "keywords": [m["word"] for m in report.matched],
        })

    def get_report(self, report_id: str) -> Optional[Report]:
        rows = self._reports({"tracking_id": f"eq.{report_id}"})
        return rows[0] if rows else None

    def list_reports(self) -> list[Report]:
        return self._reports({})

    def save_reports(self, reports: list[Report]) -> None:
        if reports:
            self._call("POST", "rpc/ja_save_reports",
                       body={"p_reports": [{**to_row(r), "note": r.note} for r in reports]})
        for report in reports:
            report.note = ""

    def next_untranslated(self, skip: set) -> Optional[Report]:
        extra = {"text_en": "eq.", "processing_status": "eq.processed", "edited_transcript": "neq."}
        if skip:
            extra["tracking_id"] = f"not.in.({','.join(sorted(skip))})"
        rows = self._call("GET", "complaints", {"select": COLUMNS,
                                                "order": "created_at", "limit": 1, **extra})
        return to_report(rows[0]) if rows else None

    def pending_processing_reports(self) -> list[Report]:
        return self._reports({"processing_status": "neq.processed"})

    def pending_embeddings(self) -> list[Report]:
        return self._reports({"embedding": "is.null"})

    # ------------------------------------------------------------ duplicate candidates
    def save_candidates(self, complaint_id: str, candidates: list[dict]) -> None:
        if not candidates:
            return
        payload = [{
            "id": c["id"],
            "similarity": c.get("similarity"),
            "distance_m": c.get("distance_m"),
            "keyword_score": c.get("similarity"),
            "citizen_choice": c.get("citizen_choice"),
        } for c in candidates]
        self._call("POST", "rpc/ja_save_duplicate_candidates",
                   body={"p_complaint": complaint_id, "p_candidates": payload})

    def list_candidates(self, complaint_id: Optional[str] = None) -> list[dict]:
        rows = self._call("POST", "rpc/ja_candidates", body={"p_complaint": complaint_id})
        return [{
            "complaint_id": row["complaint_id"],
            "candidate_id": row["candidate_id"],
            "similarity": row.get("similarity"),
            "distance_m": row.get("distance_m"),
            "citizen_choice": row.get("citizen_choice"),
            "decision": row.get("decision") or "pending",
            "created_at": row.get("created_at"),
            "decided_at": row.get("decided_at"),
        } for row in (rows or [])]

    def decide_candidate(self, complaint_id: str, candidate_id: str, decision: str) -> bool:
        return bool(self._call("POST", "rpc/ja_decide_candidate",
                               body={"p_complaint": complaint_id, "p_candidate": candidate_id,
                                     "p_decision": decision}))

    def reset_confirmed_candidates(self, report_id: str) -> None:
        self._call("POST", "rpc/ja_reset_confirmed_candidates",
                   body={"p_report": report_id})

    # ------------------------------------------------------------ audio (private bucket)
    def _storage_error(self, response, path: str):
        if response.status_code >= 300:
            raise StoreError(f"storage request failed: HTTP {response.status_code} on {path}")

    def store_audio(self, key: str, data: bytes, content_type: str = "application/octet-stream") -> str:
        path = f"storage/v1/object/{config.AUDIO_BUCKET}/{key}"
        headers = dict(self._headers)
        headers["Content-Type"] = content_type
        headers["x-upsert"] = "true"
        try:
            response = self._http.post(self._root + "/" + path, content=data, headers=headers)
        except self._errors as exc:
            raise StoreError(f"cannot reach the database ({type(exc).__name__})") from exc
        self._storage_error(response, path)
        return key

    def get_audio(self, key: str) -> Optional[bytes]:
        path = f"storage/v1/object/{config.AUDIO_BUCKET}/{key}"
        try:
            response = self._http.get(self._root + "/" + path, headers=self._headers)
        except self._errors as exc:
            raise StoreError(f"cannot reach the database ({type(exc).__name__})") from exc
        if response.status_code == 404:
            return None
        self._storage_error(response, path)
        return response.content

    # ------------------------------------------------------------ photos (private bucket)
    def store_photo(self, photo_id: str, citizen_id: str, key: str, data: bytes,
                    content_type: str = "application/octet-stream", complaint_id: Optional[str] = None,
                    size_bytes: int = 0) -> str:
        complaint_uuid = None
        if complaint_id:
            rows = self._call("GET", "complaints",
                              {"select": "id", "tracking_id": f"eq.{complaint_id}", "limit": 1})
            if rows:
                complaint_uuid = rows[0]["id"]
        path = f"storage/v1/object/{config.PHOTO_BUCKET}/{key}"
        headers = dict(self._headers)
        headers["Content-Type"] = content_type
        headers["x-upsert"] = "true"
        try:
            response = self._http.post(self._root + "/" + path, content=data, headers=headers)
        except self._errors as exc:
            raise StoreError(f"cannot reach the database ({type(exc).__name__})") from exc
        self._storage_error(response, path)
        self._call("POST", "complaint_photos", body={
            "id": photo_id,
            "complaint_id": complaint_uuid,
            "citizen_id": citizen_id,
            "storage_key": key,
            "content_type": content_type,
            "size_bytes": size_bytes,
        }, prefer="return=representation")
        return photo_id

    def get_photo(self, photo_id: str) -> Optional[dict]:
        rows = self._call("GET", "complaint_photos",
                          {"select": "id,complaint_id,citizen_id,storage_key,content_type,size_bytes",
                           "id": f"eq.{photo_id}", "limit": 1})
        return rows[0] if rows else None

    def get_photo_bytes(self, key: str) -> Optional[bytes]:
        path = f"storage/v1/object/{config.PHOTO_BUCKET}/{key}"
        try:
            response = self._http.get(self._root + "/" + path, headers=self._headers)
        except self._errors as exc:
            raise StoreError(f"cannot reach the database ({type(exc).__name__})") from exc
        if response.status_code == 404:
            return None
        self._storage_error(response, path)
        return response.content

    def bind_photos(self, photo_ids: list[str], citizen_id: str, complaint_id: str) -> list[dict]:
        complaint_rows = self._call("GET", "complaints",
                                    {"select": "id", "tracking_id": f"eq.{complaint_id}", "limit": 1})
        if not complaint_rows:
            return []
        complaint_uuid = complaint_rows[0]["id"]
        bound = []
        for photo_id in photo_ids[:3]:
            rows = self._call("GET", "complaint_photos",
                              {"select": "id,storage_key,content_type,size_bytes",
                               "id": f"eq.{photo_id}", "citizen_id": f"eq.{citizen_id}",
                               "complaint_id": "is.null", "limit": 1})
            if not rows:
                continue
            self._call("PATCH", "complaint_photos", {"id": f"eq.{photo_id}"},
                       {"complaint_id": complaint_uuid}, prefer="return=representation")
            bound.append(rows[0])
        return bound

    def list_photos(self, complaint_id: str) -> list[dict]:
        complaint_rows = self._call("GET", "complaints",
                                    {"select": "id", "tracking_id": f"eq.{complaint_id}", "limit": 1})
        if not complaint_rows:
            return []
        rows = self._call("GET", "complaint_photos",
                          {"select": "id,storage_key,content_type,size_bytes",
                           "complaint_id": f"eq.{complaint_rows[0]['id']}",
                           "order": "created_at,id"})
        return rows or []

    def delete_photo(self, photo_id: str) -> bool:
        rows = self._call("GET", "complaint_photos",
                          {"select": "storage_key", "id": f"eq.{photo_id}", "limit": 1})
        if not rows:
            return False
        key = rows[0]["storage_key"]
        path = f"storage/v1/object/{config.PHOTO_BUCKET}/{key}"
        try:
            response = self._http.delete(self._root + "/" + path, headers=self._headers)
        except self._errors as exc:
            raise StoreError(f"cannot reach the database ({type(exc).__name__})") from exc
        if response.status_code != 404:
            self._storage_error(response, path)
        deleted = self._call("DELETE", "complaint_photos", {"id": f"eq.{photo_id}", "select": "id"},
                             prefer="return=representation")
        return bool(deleted)

    def delete_photos_for_report(self, complaint_id: str) -> int:
        photos = self.list_photos(complaint_id)
        for photo in photos:
            self.delete_photo(photo["id"])
        return len(photos)

    # ------------------------------------------------------------ deleted duplicates
    def delete_report(self, report: Report, main: Report) -> None:
        self.delete_photos_for_report(report.id)
        self._call("POST", "rpc/ja_delete_duplicate",
                   body={"p_tracking_id": report.id, "p_main_tracking_id": main.id})

    def _gone(self, extra: dict) -> list[Deleted]:
        params = {"select": "tracking_id,citizen_id,created_at,complaints(tracking_id)",
                  "order": "tracking_id", **extra}
        return [Deleted(row["tracking_id"], row["complaints"]["tracking_id"], row["citizen_id"],
                        parse_time(row["created_at"])) for row in self._all("deleted_complaints", params)]

    def get_deleted(self, report_id: str) -> Optional[Deleted]:
        rows = self._gone({"tracking_id": f"eq.{report_id}"})
        return rows[0] if rows else None

    def list_deleted(self) -> list[Deleted]:
        return self._gone({})
