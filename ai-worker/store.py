"""Data storage. service.py talks to data only through these methods.

SupabaseStore  used when SUPABASE_URL and SUPABASE_SECRET_KEY are set.
               Tables: Backend/supabase/migrations/
MemoryStore    used otherwise (and by the tests). Everything is lost on restart.

Run ONE uvicorn worker: login sessions and OTP codes are held in memory.
"""
import itertools
import json
import re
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
    pending_processing: bool
    created_at: datetime
    updated_at: datetime
    group_id: str
    previous_group_id: Optional[str] = None  # set by merge/unmerge, used by undo
    link: str = "new"  # new | auto | citizen | officer_merged | officer_unmerged
    history: list[dict] = field(default_factory=list)
    text_en: str = ""  # English translation, filled in the background
    declined_group: str = ""  # issue the citizen said is NOT the same
    note: str = ""  # public note waiting to be saved with the next status change


@dataclass
class Deleted:
    """What remains of a deleted duplicate."""

    id: str
    main_id: str
    reporter_hash: str
    created_at: datetime


class StoreError(Exception):
    """The database could not be reached or refused the request."""


def seed_rows() -> list[dict]:
    with open(config.DATA_DIR / "categories.json", encoding="utf-8") as f:
        return [{"word": word, "category": category, "severity": severity}
                for category, spec in json.load(f).items()
                for word, severity in spec["keywords"].items()]


class MemoryStore:
    name = "memory"

    def __init__(self):
        self._reports: dict[str, Report] = {}
        self._deleted: dict[str, Deleted] = {}
        self._keywords: dict[int, dict] = {}
        self._audit: list[dict] = []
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
        return next((r for r in self._reports.values() if not r.text_en and r.id not in skip), None)

    def pending_embeddings(self) -> list[Report]:
        return [r for r in self._reports.values() if r.embedding is None]

    # ------------------------------------------------------------ deleted duplicates
    def delete_report(self, report: Report, main: Report) -> None:
        for gone in self._deleted.values():
            if gone.main_id == report.id:
                gone.main_id = main.id
        self._deleted[report.id] = Deleted(report.id, main.id, report.reporter_hash, report.created_at)
        del self._reports[report.id]

    def get_deleted(self, report_id: str) -> Optional[Deleted]:
        return self._deleted.get(report_id)

    def list_deleted(self) -> list[Deleted]:
        return list(self._deleted.values())


# ================================================================ Supabase

PAGE = 500  # Supabase returns at most 1000 rows per request

COLUMNS = ("tracking_id,citizen_id,edited_transcript,original_transcript,latitude,longitude,address,"
           "municipality,ward,embedding,category,severity,matched,needs_review,status,processing_status,"
           "created_at,group_id,previous_group_id,declined_group,link_type,text_en,"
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
    pending = row["processing_status"] != "processed"
    created = parse_time(row["created_at"])
    return Report(
        id=row["tracking_id"], reporter_hash=row["citizen_id"],
        transcript=row["edited_transcript"] or row["original_transcript"] or "",
        original_transcript=row["original_transcript"] or "",
        lat=row["latitude"], lng=row["longitude"], address=row["address"] or "",
        municipality=row["municipality"] or "", ward="" if row["ward"] is None else str(row["ward"]),
        embedding=row["embedding"], category=row["category"], severity=row["severity"],
        matched=row["matched"] or [], needs_review=row["needs_review"],
        status="pending_processing" if pending and row["status"] == "submitted" else row["status"],
        pending_processing=pending, created_at=created,
        updated_at=parse_time(row["status_history"][-1]["created_at"]) if history else created,
        group_id=row["group_id"], previous_group_id=row["previous_group_id"], link=row["link_type"],
        history=history, text_en=row["text_en"] or "", declined_group=row["declined_group"] or "",
    )


def to_row(r: Report) -> dict:
    """Columns that may change after a report is created."""
    return {
        "tracking_id": r.id,
        "status": "submitted" if r.status == "pending_processing" else r.status,
        "processing_status": "pending_processing" if r.pending_processing else "processed",
        "group_id": r.group_id, "previous_group_id": r.previous_group_id, "link_type": r.link,
        "category": r.category, "severity": r.severity, "matched": r.matched,
        "needs_review": r.needs_review, "text_en": r.text_en, "embedding": r.embedding,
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
        self._http = client or httpx.Client(timeout=20)
        self._base = url.rstrip("/") + "/rest/v1/"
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

    # ------------------------------------------------------------ reports
    def _reports(self, extra: dict) -> list[Report]:
        params = {"select": COLUMNS, "order": "created_at,tracking_id", "status_history.order": "id",
                  "category": "not.is.null", **extra}  # rows without a category were not made by us
        return [to_report(row) for row in self._all("complaints", params)]

    def add_report(self, report: Report) -> None:
        self._call("POST", "complaints", body={
            **to_row(report), "citizen_id": report.reporter_hash,
            "original_transcript": report.original_transcript, "edited_transcript": report.transcript,
            "latitude": report.lat, "longitude": report.lng, "address": report.address,
            "municipality": report.municipality, "ward": ward_number(report.ward),
            "declined_group": report.declined_group, "created_at": report.created_at.isoformat(),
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
        extra = {"text_en": "eq."}
        if skip:
            extra["tracking_id"] = f"not.in.({','.join(sorted(skip))})"
        rows = self._call("GET", "complaints", {"select": COLUMNS, "category": "not.is.null",
                                                "order": "created_at", "limit": 1, **extra})
        return to_report(rows[0]) if rows else None

    def pending_embeddings(self) -> list[Report]:
        return self._reports({"embedding": "is.null"})

    # ------------------------------------------------------------ deleted duplicates
    def delete_report(self, report: Report, main: Report) -> None:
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
