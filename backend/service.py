"""Business rules of JanAawaz. main.py handles HTTP; store.py handles storage.

A processed report is merged automatically only when every hard gate passes and its
merge score reaches the auto threshold. Gray-zone matches are flagged for an officer.
Every move is written to audit_logs and can be undone. Rules: data/categories.json.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import re
import secrets
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional

import config
from photo_service import reencode_photo
from core import classifier, rules, scorer
from core.geo import haversine_m, in_nepal
from core.normalize import clean_text
from store import Report, StoreError, parse_time

log = logging.getLogger("janaawaz.service")

PHONE_RE = re.compile(r"^9[678]\d{8}$")
AUDIO_KEY_RE = re.compile(r"^audio/[0-9a-f]{32}\.(webm|ogg|mp3|m4a|mp4|wav)$")
MOCK_OTP = "111111"
SESSION_HOURS = 12
OPEN_STATUSES = ("submitted", "under_review", "in_progress")
CLOSED_STATUSES = scorer.CLOSED_STATUSES
MERGED_LINKS = ("auto", "officer_merged")
ALLOWED_STATUSES = ("under_review", "in_progress", "resolved", "rejected")
ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CONTENT_EXTENSIONS = {
    "audio/webm": "webm", "video/webm": "webm", "audio/ogg": "ogg",
    "audio/mpeg": "mp3", "audio/mp4": "m4a", "video/mp4": "mp4",
    "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav",
}


class ServiceError(Exception):
    """An error with an HTTP status and a message safe to show the user."""

    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def normalize_phone(raw: str) -> str:
    text = clean_text(raw or "").replace(" ", "").replace("-", "")
    if text.startswith("+977"):
        digits = text[4:]
    elif text.startswith("977") and len(text) == 13:
        digits = text[3:]
    else:
        digits = text
    if not PHONE_RE.match(digits):
        raise ServiceError(422, "Enter a valid Nepali mobile number (98..., 97..., 96...).")
    return "+977" + digits


def _iso(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _display_status(report: Report) -> str:
    if report.status == "submitted" and report.processing_status != "processed":
        return "pending_processing"
    return report.status


def _pill(report: Report, anchor: Report) -> str:
    """Status shown on a pill. A merged report reads "merged" until work actually starts."""
    if report.id == anchor.id or report.link not in MERGED_LINKS:
        return _display_status(report)
    return anchor.status if anchor.status in ("in_progress", *CLOSED_STATUSES) else "merged"


def _place(report: Report) -> str:
    ward = f"Ward {report.ward}" if report.ward else ""
    parts = [p for p in (report.address.strip(), ward, report.municipality.strip()) if p]
    return ", ".join(parts) or f"{report.lat:.4f}, {report.lng:.4f}"


class Service:
    def __init__(self, store, *, transcribe: Optional[Callable[[bytes], str]] = None,
                 embed: Optional[Callable[[str], Optional[list[float]]]] = None,
                 translate: Optional[Callable[[str], str]] = None,
                 now: Optional[Callable[[], datetime]] = None,
                 random: Optional[Callable[[int], str]] = None,
                 similar: Optional[Callable] = None):
        self.store = store
        self._similar = similar  # semantic keyword fallback; None = spelling autocorrect only
        self._merge_lock = threading.RLock()  # two simultaneous submits must see each other
        self._transcribe = transcribe or (lambda data: "")
        self._embed = embed or (lambda text: None)
        self._translate = translate or (lambda text: "")
        self._now = now or (lambda: datetime.now(timezone.utc))
        self._random = random or secrets.token_hex
        self._sessions: dict[str, dict] = {}
        self._login_failures: list[datetime] = []
        self._translate_skip: set[str] = set()

    # ------------------------------------------------------------------ auth
    def send_otp(self, phone: str) -> dict:
        normalize_phone(phone)
        if config.OTP_MODE != "mock":
            raise ServiceError(503, "SMS sign-in is not set up yet.")
        return {"ok": True}

    def verify_otp(self, phone: str, code: str) -> dict:
        normalized = normalize_phone(phone)
        if config.OTP_MODE != "mock":
            raise ServiceError(503, "SMS sign-in is not set up yet.")
        if not hmac.compare_digest(str(code or "").strip(), MOCK_OTP):
            raise ServiceError(400, "The code is not correct.")
        token = self._random(24)
        self._sessions[token] = {"phone": normalized, "role": "citizen",
                                 "expires": self._now() + timedelta(hours=SESSION_HOURS)}
        return {"token": token, "phone": normalized}

    def login_officer(self, passcode: str) -> dict:
        if not config.OFFICER_PASSCODE:
            raise ServiceError(503, "The officer passcode is not configured.")
        now = self._now()
        self._login_failures = [t for t in self._login_failures if now - t < timedelta(minutes=5)]
        if len(self._login_failures) >= 10:
            raise ServiceError(429, "Too many attempts. Wait five minutes and try again.")
        if not hmac.compare_digest(str(passcode or ""), config.OFFICER_PASSCODE):
            self._login_failures.append(now)
            raise ServiceError(401, "The passcode is not correct.")
        self._login_failures.clear()
        token = self._random(24)
        self._sessions[token] = {"phone": "", "role": "officer",
                                 "expires": now + timedelta(hours=SESSION_HOURS)}
        return {"token": token}

    def login_demo_officer(self, username: str) -> dict:
        identity = (username or "").strip()
        if not identity:
            raise ServiceError(422, "Enter a username.")
        now = self._now()
        token = self._random(24)
        self._sessions[token] = {"username": identity, "role": "demo_officer",
                                 "expires": now + timedelta(hours=SESSION_HOURS)}
        return {"token": token, "username": identity}

    def _session(self, token: str, role: str) -> dict:
        session = self._sessions.get(token or "")
        if not session or session["role"] != role:
            raise ServiceError(401, "Sign in again.")
        if session["expires"] <= self._now():
            self._sessions.pop(token, None)
            raise ServiceError(401, "Your session ended. Sign in again.")
        return session

    def citizen_session(self, token: str) -> str:
        return self._session(token, "citizen")["phone"]

    def officer_session(self, token: str) -> None:
        self._session(token, "officer")

    def officer_view_session(self, token: str) -> None:
        session = self._sessions.get(token or "")
        if not session or session["role"] not in ("officer", "demo_officer"):
            raise ServiceError(401, "Sign in again.")
        if session["expires"] <= self._now():
            self._sessions.pop(token, None)
            raise ServiceError(401, "Your session ended. Sign in again.")

    def _reporter(self, phone: str) -> str:
        fallback = hmac.new((config.PHONE_HASH_PEPPER or "").encode(), phone.encode(),
                            hashlib.sha256).hexdigest()
        return self.store.citizen_id(phone, fallback)

    # ------------------------------------------------------------------ helpers
    def _new_id(self) -> str:
        for _ in range(50):
            report_id = "JA-" + "".join(secrets.choice(ID_ALPHABET) for _ in range(6))
            if not self.store.get_report(report_id) and not self.store.get_deleted(report_id):
                return report_id
        raise ServiceError(503, "Could not create a Research ID. Try again.")

    def _keywords(self) -> list[dict]:
        return self.store.list_keywords()

    def _classify(self, transcript: str, keywords: Optional[list[dict]] = None) -> dict:
        keywords = self._keywords() if keywords is None else keywords
        try:
            return classifier.classify(transcript, keywords, self._similar)
        except Exception as exc:  # the model is optional here; spelling rules still work
            log.warning("Similar-meaning lookup unavailable: %s", exc)
            return classifier.classify(transcript, keywords)

    @staticmethod
    def _apply(report: Report, info: dict) -> bool:
        keys = ("category", "base_severity", "severity", "matched", "modifiers", "needs_review")
        changed = any(getattr(report, k) != info[k] for k in keys)
        for k in keys:
            setattr(report, k, info[k])
        return changed

    def _groups(self) -> dict[str, list[Report]]:
        groups: dict[str, list[Report]] = {}
        for r in self.store.list_reports():
            groups.setdefault(r.group_id, []).append(r)
        for members in groups.values():
            members.sort(key=lambda r: (r.created_at, r.id))
        return groups

    def _matches(self, report: Report) -> list[dict]:
        """Clusters scoring at or above the review threshold, best first. Changes nothing."""
        matches = []
        for group_id, members in self._groups().items():
            if group_id == report.group_id or any(m.id == report.id for m in members):
                continue
            breakdown = scorer.merge_score(report, scorer.build_cluster(members))
            if breakdown and scorer.decide(breakdown["merge_score"], report.category) != "new":
                matches.append({"id": members[0].id, "group_id": group_id, "report": members[0],
                                "breakdown": breakdown})
        matches.sort(key=lambda m: (-m["breakdown"]["merge_score"], m["breakdown"]["distance_m"], m["id"]))
        return matches

    def _reason(self, breakdown: dict) -> str:
        metres = int(round(breakdown["distance_m"]))
        percent = round(breakdown["cosine_sim"] * 100)
        return f"Same category, {metres} m away, {percent}% similar wording"

    def _audit(self, actor: str, action: str, report_id: str = "", cluster_id: str = "",
               detail: Optional[dict] = None) -> None:
        try:
            self.store.add_audit_log({"at": _iso(self._now()), "actor": actor, "action": action,
                                      "report_id": report_id, "cluster_id": cluster_id,
                                      "detail": detail or {}})
        except StoreError as exc:
            log.error("Audit log write failed (%s %s %s): %s", actor, action, report_id, exc)

    def _breakdown(self, members: list[Report], deleted_count: int = 0) -> dict:
        members = sorted(members, key=lambda r: (r.created_at, r.id))
        anchor = members[0]
        end = self._public_updated(anchor) if anchor.status in CLOSED_STATUSES else self._now()
        hours = (end - anchor.created_at).total_seconds() / 3600
        count = len(members) + deleted_count
        if rules.PRIORITY["crowd_counts"] == "people":
            count = len({r.reporter_hash for r in members})
        return scorer.scoring_breakdown(members, count, hours)

    def _refresh(self, *group_ids: str) -> None:
        """Recompute and persist the score breakdown of the clusters that changed."""
        groups = self._groups()
        deleted = self.store.list_deleted()
        changed = []
        for group_id in set(group_ids):
            members = groups.get(group_id)
            if not members:
                continue
            ids = {m.id for m in members}
            breakdown = self._breakdown(members, sum(g.main_id in ids for g in deleted))
            for r in members:
                r.scoring_breakdown = breakdown
                changed.append(r)
        if changed:
            self._save(changed)

    def _auto_match(self, report: Report, duplicate_of: Optional[str],
                    duplicate_choice: Optional[str]) -> None:
        """Merge, flag or leave as a new cluster. Only ever runs on a report nobody has moved."""
        alone = [r for r in self.store.list_reports() if r.group_id == report.group_id]
        untouched = len(alone) == 1 and report.link == "new" and report.previous_group_id is None
        matches = self._matches(report) if untouched else []
        payload = [{"id": m["id"], "similarity": m["breakdown"]["cosine_sim"],
                    "distance_m": m["breakdown"]["distance_m"],
                    "citizen_choice": duplicate_choice if duplicate_of == m["id"] else None}
                   for m in matches]
        # the citizen's answer is kept as a signal even when the pair did not score
        if duplicate_of and duplicate_choice in ("same", "different") \
                and not any(p["id"] == duplicate_of for p in payload):
            other = self.store.get_report(duplicate_of)
            if other and other.id != report.id:
                distance = haversine_m(other.lat, other.lng, report.lat, report.lng)
                payload.append({"id": other.id, "similarity": None, "distance_m": round(distance, 1),
                                "citizen_choice": duplicate_choice})
        if payload:
            self.store.save_candidates(report.id, payload)
        if not matches:
            self._refresh(report.group_id)
            return

        best = matches[0]
        detail = {**best["breakdown"], "citizen_choice": duplicate_choice}
        action = scorer.decide(best["breakdown"]["merge_score"], report.category)
        # a citizen who says "different" gets an officer's eyes instead of an automatic merge
        if action == "merge" and duplicate_of == best["id"] and duplicate_choice == "different":
            action = "review"
        if action == "merge":
            report.previous_group_id, report.previous_link = report.group_id, report.link
            report.group_id, report.link = best["group_id"], "auto"
            self._save([report])
            self.store.decide_candidate(report.id, best["id"], "confirmed")
            self._refresh(report.group_id)
            self._audit("auto_merge", "merge", report.id, report.group_id, detail)
        else:
            report.possible_duplicate_of = best["group_id"]
            report.duplicate_score = best["breakdown"]["merge_score"]
            self._save([report])
            self._refresh(report.group_id)
            self._audit("auto_merge", "flag_for_review", report.id, best["group_id"], detail)

    def _store_audio_key(self, data: bytes, content_type: str) -> str:
        ct = (content_type or "").split(";")[0].strip().lower()
        ext = CONTENT_EXTENSIONS.get(ct)
        if not ext:
            head = data[:12]
            if head.startswith(b"\x1aE\xdf\xa3"):
                ext = "webm"
            elif head.startswith(b"OggS"):
                ext = "ogg"
            elif head.startswith(b"RIFF"):
                ext = "wav"
            elif head.startswith(b"ID3") or head.startswith(b"\xff\xfb"):
                ext = "mp3"
            elif b"ftyp" in head:
                ext = "mp4"
            else:
                ext = "webm"
        key = f"audio/{secrets.token_hex(16)}.{ext}"
        try:
            return self.store.store_audio(key, data, ct or "application/octet-stream")
        except StoreError as exc:
            raise ServiceError(503, "Audio storage is not available. Try again.") from exc

    # ------------------------------------------------------------------ audio
    def transcribe_audio(self, data: bytes, content_type: str = "") -> dict:
        if not data:
            raise ServiceError(400, "The recording is empty.")
        if len(data) > config.MAX_AUDIO_BYTES:
            raise ServiceError(413, "The recording is too large (15 MB maximum).")
        # Durable first: the audio is stored before ASR runs.
        key = self._store_audio_key(data, content_type)
        transcript = ""
        pending = False
        try:
            transcript = clean_text(self._transcribe(data) or "")
        except ValueError as exc:
            # decode() raises ValueError for unreadable or too-long recordings
            message = str(exc) or "Not a readable recording"
            if "readable" in message.lower() or "too long" in message.lower() or "no audio" in message.lower():
                raise ServiceError(422, message) from exc
            log.warning("ASR unavailable: %s", exc)
            pending = True
        except Exception as exc:  # model not loaded / offline / missing file
            log.warning("ASR unavailable: %s", exc)
            pending = True
        if not transcript:
            pending = True
        return {"transcript": transcript, "original_transcript": transcript,
                "pending_processing": pending, "audio_key": key}

    # ------------------------------------------------------------------ citizen
    def duplicates(self, transcript: str, lat: float, lng: float) -> list[dict]:
        text = clean_text(transcript or "")
        if not text:
            return []
        if not in_nepal(lat, lng):
            raise ServiceError(422, "The location must be inside Nepal.")
        try:
            vector = self._embed(text)
        except Exception as exc:
            log.warning("Embedding unavailable for duplicate check: %s", exc)
            return []
        if not vector:
            return []
        info = self._classify(text)
        if rules.category(info["category"]).get("private"):
            return []  # never show one citizen another's sensitive report
        probe = Report(
            id="", reporter_hash="", transcript=text, original_transcript=text, lat=lat, lng=lng,
            address="", municipality="", ward="", embedding=vector, category=info["category"],
            severity=info["severity"], matched=info["matched"], needs_review=info["needs_review"],
            status="submitted", processing_status="processed", created_at=self._now(),
            updated_at=self._now(), group_id="",
        )
        out = []
        for match in self._matches(probe)[:3]:
            anchor = match["report"]
            out.append({
                "id": anchor.id,
                "description": anchor.transcript[:160],
                "status": _display_status(anchor),
                "location": _place(anchor),
                "similarity": match["breakdown"]["cosine_sim"],
                "reason": self._reason(match["breakdown"]),
            })
        return out

    # ------------------------------------------------------------------ photos
    def upload_photo(self, phone: str, data: bytes, filename: str, content_type: str) -> dict:
        if len(data) > config.MAX_PHOTO_BYTES:
            raise ServiceError(413, "Photo is too large (8 MB maximum).")
        try:
            reencoded, output_type, storage_key = reencode_photo(data, config.MAX_PHOTO_BYTES)
        except ValueError as exc:
            raise ServiceError(422, str(exc)) from exc
        citizen_id = self._reporter(phone)
        photo_id = str(uuid.uuid4())
        try:
            self.store.store_photo(
                photo_id, citizen_id, storage_key, reencoded, output_type,
                size_bytes=len(reencoded),
            )
        except StoreError as exc:
            raise ServiceError(503, "Photo storage is not available. Try again.") from exc
        return {
            "id": photo_id,
            "content_type": output_type,
            "size_bytes": len(reencoded),
        }

    def delete_draft_photo(self, phone: str, photo_id: str) -> dict:
        citizen_id = self._reporter(phone)
        photo = self.store.get_photo(photo_id)
        if photo is None:
            raise ServiceError(404, "Photo not found.")
        owner = photo.citizen_id if hasattr(photo, "citizen_id") else photo.get("citizen_id")
        complaint_id = photo.complaint_id if hasattr(photo, "complaint_id") else photo.get("complaint_id")
        if owner != citizen_id or complaint_id is not None:
            raise ServiceError(403, "You cannot delete this photo.")
        if not self.store.delete_photo(photo_id):
            raise ServiceError(404, "Photo not found.")
        return {"deleted": True}

    def citizen_photo(self, phone: str, photo_id: str):
        citizen_id = self._reporter(phone)
        photo = self.store.get_photo(photo_id)
        if photo is None:
            return None
        owner = photo.citizen_id if hasattr(photo, "citizen_id") else photo.get("citizen_id")
        if owner != citizen_id:
            raise ServiceError(403, "You cannot view this photo.")
        key = photo.storage_key if hasattr(photo, "storage_key") else photo.get("storage_key")
        content_type = photo.content_type if hasattr(photo, "content_type") else photo.get("content_type")
        try:
            data = self.store.get_photo_bytes(key)
        except StoreError as exc:
            raise ServiceError(503, "Photo storage is not available.") from exc
        if data is None:
            return None
        return data, content_type or "application/octet-stream"

    def officer_photo(self, photo_id: str):
        photo = self.store.get_photo(photo_id)
        if photo is None:
            return None
        key = photo.storage_key if hasattr(photo, "storage_key") else photo.get("storage_key")
        content_type = photo.content_type if hasattr(photo, "content_type") else photo.get("content_type")
        try:
            data = self.store.get_photo_bytes(key)
        except StoreError as exc:
            raise ServiceError(503, "Photo storage is not available.") from exc
        if data is None:
            return None
        return data, content_type or "application/octet-stream"

    def submit(self, phone: str, body) -> dict:
        transcript = clean_text(getattr(body, "transcript", "") or "")
        original = clean_text(getattr(body, "original_transcript", "") or "")
        audio_key = (getattr(body, "audio_key", None) or "").strip()
        if audio_key and not AUDIO_KEY_RE.match(audio_key):
            raise ServiceError(422, "The audio reference is not valid.")
        if not transcript and not audio_key:
            raise ServiceError(422, "Add a description or a recording.")
        if body.lat is None or body.lng is None:
            raise ServiceError(422, "Choose a location on the map.")
        lat, lng = float(body.lat), float(body.lng)
        if not in_nepal(lat, lng):
            raise ServiceError(422, "The location must be inside Nepal.")
        if body.ward and not (body.ward.strip().isascii() and body.ward.strip().isdigit()):
            raise ServiceError(422, "Ward must be a number.")

        reporter = self._reporter(phone)
        info = self._classify(transcript)
        now = self._now()
        report = Report(
            id=self._new_id(), reporter_hash=reporter, transcript=transcript,
            original_transcript=original or transcript,
            lat=lat, lng=lng, address=(body.address or "").strip(),
            municipality=(body.municipality or "").strip(), ward=(body.ward or "").strip(),
            embedding=None, category=info["category"], severity=info["severity"],
            matched=info["matched"], needs_review=info["needs_review"],
            status="submitted", processing_status="pending_processing",
            created_at=now, updated_at=now, group_id="",
            history=[{"status": "submitted", "at": _iso(now)}],
            audio_path=audio_key,
            location_source=getattr(body, "location_source", "map_pin"),
            base_severity=info["base_severity"], modifiers=info["modifiers"],
        )
        report.group_id = report.id
        # Save before any AI result or photo bind, so the report and its Research ID survive failures.
        try:
            self.store.add_report(report)
        except StoreError as exc:
            raise ServiceError(503, "The database is not available. Try again.") from exc
        photo_ids = [str(value) for value in (getattr(body, "photo_ids", []) or [])[:3]]
        if photo_ids:
            try:
                self.store.bind_photos(photo_ids, reporter, report.id)
            except StoreError as exc:
                log.warning("Could not bind photos for %s: %s", report.id, exc)

        pending_flag = bool(getattr(body, "pending_processing", False))
        if pending_flag or not transcript:
            report.processing_status = "pending_processing"
            self._save([report])
        else:
            self._process_report(report, duplicate_of=body.duplicate_of,
                                 duplicate_choice=body.duplicate_choice)

        return {
            "id": report.id, "status": _display_status(report),
            "submitted_at": _iso(report.created_at), "location": _place(report),
            "processing_pending": report.processing_status != "processed",
        }

    def _save(self, reports: list[Report]) -> None:
        try:
            self.store.save_reports(reports)
        except StoreError as exc:
            raise ServiceError(503, "The database is not available. Try again.") from exc

    def _process_report(self, report: Report, duplicate_of: Optional[str] = None,
                        duplicate_choice: Optional[str] = None) -> bool:
        """Embed, classify and save candidates. Returns True when processed."""
        text = report.transcript.strip()
        if not text:
            report.processing_status = "pending_processing"
            self._save([report])
            return False
        self._apply(report, self._classify(text))
        if report.embedding is None:
            try:
                vector = self._embed(text)
            except Exception as exc:
                log.warning("Embedding unavailable for %s: %s", report.id, exc)
                vector = None
            if not vector:
                report.processing_status = "pending_processing"
                self._save([report])
                return False
            report.embedding = vector
        report.processing_status = "processed"
        with self._merge_lock:
            self._save([report])
            try:
                self._auto_match(report, duplicate_of, duplicate_choice)
            except (StoreError, ServiceError) as exc:  # the report itself is already safe
                log.warning("Could not match %s: %s", report.id, exc)
        return True

    def my_complaints(self, phone: str) -> list[dict]:
        reporter = self._reporter(phone)
        items = []
        reports = self.store.list_reports()
        anchors: dict[str, Report] = {}
        for r in sorted(reports, key=lambda x: (x.created_at, x.id)):
            anchors.setdefault(r.group_id, r)
        for r in sorted(reports, key=lambda x: x.created_at, reverse=True):
            if r.reporter_hash != reporter:
                continue
            photos = [
                {k: v for k, v in photo.items() if k != "storage_key"}
                for photo in self.store.list_photos(r.id)
            ]
            items.append({"id": r.id, "description": r.transcript, "location": _place(r),
                          "status": _pill(r, anchors[r.group_id]), "created_at": _iso(r.created_at),
                          "municipality": r.municipality, "ward": r.ward,
                          "photos": photos, "photo_count": len(photos)})
        for gone in self.store.list_deleted():
            if gone.reporter_hash != reporter:
                continue
            main = self.store.get_report(gone.main_id)
            items.append({"id": gone.id, "description": "", "location": _place(main) if main else "",
                          "status": _display_status(main) if main else "submitted",
                          "created_at": _iso(gone.created_at)})
        items.sort(key=lambda x: x["created_at"], reverse=True)
        return items

    def _anchor_of(self, report: Report) -> Report:
        if report.link not in MERGED_LINKS:
            return report
        same = [r for r in self.store.list_reports() if r.group_id == report.group_id]
        return min(same or [report], key=lambda r: (r.created_at, r.id))

    def track(self, report_id: str) -> dict:
        report = self.store.get_report(report_id)
        if report is None:
            gone = self.store.get_deleted(report_id)
            if gone is None:
                raise ServiceError(404, "No report has that Research ID.")
            main = self.store.get_report(gone.main_id)
            if main is None:
                raise ServiceError(404, "No report has that Research ID.")
            updated = self._public_updated(main)
            return {"id": gone.id, "status": _display_status(main),
                    "location": _place(main), "created_at": _iso(gone.created_at),
                    "updated_at": _iso(updated), "history": main.history}
        updated = self._public_updated(report)
        return {"id": report.id, "status": _pill(report, self._anchor_of(report)),
                "location": _place(report), "created_at": _iso(report.created_at),
                "updated_at": _iso(updated), "history": report.history}

    def _public_updated(self, report: Report) -> datetime:
        """Latest status_history.created_at, never complaints.updated_at."""
        if report.history:
            return max((parse_time(h["at"]) if isinstance(h["at"], str) else h["at"])
                       for h in report.history)
        return report.created_at

    def public_stats(self) -> dict:
        now = self._now()
        completed = delayed = unaddressed = 0
        latest: Optional[datetime] = None
        for r in self.store.list_reports():
            if r.status == "rejected":
                continue
            updated = self._public_updated(r)
            if latest is None or updated > latest:
                latest = updated
            if r.status == "resolved":
                completed += 1
            elif now - r.created_at > timedelta(days=config.DELAY_DAYS):
                delayed += 1
            else:
                unaddressed += 1
        return {"completed": completed, "delayed": delayed, "unaddressed": unaddressed,
                "total": completed + delayed + unaddressed,
                "updated_at": _iso(latest) if latest else None}

    # ------------------------------------------------------------------ officer queue
    def queue(self, closed: bool = False) -> dict:
        reports = self.store.list_reports()
        groups: dict[str, list[Report]] = {}
        for r in reports:
            groups.setdefault(r.group_id, []).append(r)
        deleted = self.store.list_deleted()
        deleted_by_group: dict[str, list] = {}
        deleted_by_main: dict[str, list] = {}
        for gone in deleted:
            main = next((r for r in reports if r.id == gone.main_id), None)
            if main:
                deleted_by_group.setdefault(main.group_id, []).append(gone)
                deleted_by_main.setdefault(main.id, []).append(gone)

        candidates = self.store.list_candidates()
        candidates_by_complaint: dict[str, list] = {}
        for row in candidates:
            candidates_by_complaint.setdefault(row["complaint_id"], []).append(row)

        result = []
        for group_id, members in groups.items():
            members.sort(key=lambda r: (r.created_at, r.id))
            anchor = members[0]
            group_statuses = {r.status for r in members}
            if closed and not any(s in CLOSED_STATUSES for s in group_statuses):
                continue
            if not closed and all(s in CLOSED_STATUSES for s in group_statuses):
                continue
            reporters = {r.reporter_hash for r in members}
            gone_here = deleted_by_group.get(group_id, [])
            for gone in gone_here:
                reporters.add(gone.reporter_hash)
            unique = len(reporters)
            main_ids = {m.id for m in members}
            breakdown = self._breakdown(members, sum(g.main_id in main_ids for g in deleted))
            severity, score = breakdown["effective_severity"], breakdown["priority_score"]
            level = scorer.level(severity)
            status = anchor.status
            places = [_place(r) for r in members]
            cluster = scorer.build_cluster(members)
            centroid = {"lat": round(cluster.lat, 6), "lng": round(cluster.lng, 6)}
            out_members = []
            for r in members:
                rows = [c for c in candidates_by_complaint.get(r.id, [])
                        if c["candidate_id"] != r.id]
                cand_out = []
                for c in rows:
                    other = self.store.get_report(c["candidate_id"])
                    if other is None:
                        continue
                    cand_out.append({
                        "id": other.id,  # candidate's id, used by UI
                        "candidate_id": c["candidate_id"],
                        "similarity": c.get("similarity"),
                        "distance_m": c.get("distance_m"),
                        "citizen_choice": c.get("citizen_choice"),
                        "decision": c.get("decision") or "pending",
                        "same_group": other.group_id == r.group_id,
                        "candidate": {
                            "id": other.id, "transcript": other.transcript,
                            "status": _display_status(other), "place": _place(other),
                            "created_at": _iso(other.created_at),
                            "photos": [
                                {k: v for k, v in photo.items() if k != "storage_key"}
                                for photo in self.store.list_photos(other.id)
                            ],
                        },
                    })
                distance = round(haversine_m(cluster.lat, cluster.lng, r.lat, r.lng), 1)
                similarity = None
                if r.embedding and cluster.centroid_embedding:
                    similarity = round(scorer.cosine(r.embedding, cluster.centroid_embedding), 4)
                photos = [
                    {k: v for k, v in photo.items() if k != "storage_key"}
                    for photo in self.store.list_photos(r.id)
                ]
                out_members.append({
                    "id": r.id, "transcript": r.transcript,
                    "original_transcript": r.original_transcript,
                    "text_en": r.text_en, "level": scorer.level(r.severity),
                    "category": r.category, "severity": r.severity, "matched": r.matched,
                    "needs_review": r.needs_review, "status": _pill(r, anchor),
                    "merged": r.id != anchor.id and r.link in MERGED_LINKS,
                    "location_source": r.location_source, "base_severity": r.base_severity,
                    "modifiers": r.modifiers, "duplicate_score": r.duplicate_score,
                    "possible_duplicate_of": r.possible_duplicate_of,
                    "processing_status": r.processing_status,
                    "has_audio": bool(r.audio_path),
                    "place": _place(r), "lat": r.lat, "lng": r.lng,
                    "created_at": _iso(r.created_at), "link": r.link,
                    "is_anchor": r.id == anchor.id,
                    "can_undo": r.previous_group_id is not None,
                    "distance_m": distance, "similarity": similarity,
                    "reporter": r.reporter_hash[:8],
                    "candidates": cand_out,
                    "photos": photos,
                    "photo_count": len(photos),
                })
            all_gone = gone_here + [g for mid, gs in deleted_by_main.items()
                                    if any(m.id == mid for m in members) for g in gs]
            # avoid double counting
            seen_gone, gone_list = set(), []
            for g in all_gone:
                if g.id not in seen_gone:
                    seen_gone.add(g.id)
                    gone_list.append(g)
            result.append({
                "group_id": group_id, "rank": 0, "category": anchor.category,
                "severity": severity, "urgent": level == "high", "scoring_breakdown": breakdown,
                "level": level, "reporters": unique, "report_count": len(members),
                "deleted_count": len(gone_list),
                "multiplier": breakdown["crowd_multiplier"], "score": score,
                "status": status, "centroid": centroid, "place": places[0],
                "headline": anchor.transcript[:90], "oldest_at": _iso(anchor.created_at),
                "members": out_members,
                "sort": (anchor.created_at, group_id),
            })
        result.sort(key=scorer.sort_key)
        for index, group in enumerate(result, start=1):
            group["rank"] = index
            group.pop("sort", None)
        return {
            "groups": result,
            "parameters": {
                **rules.MERGE, **rules.PRIORITY, "delay_days": config.DELAY_DAYS,
                "categories": self.categories(),
            },
            "generated_at": _iso(self._now()),
        }

    # ------------------------------------------------------------------ candidates
    def _clear_flag(self, report: Report) -> None:
        if report.possible_duplicate_of:
            report.possible_duplicate_of = report.duplicate_score = None
            self._save([report])

    def _find_candidate(self, complaint_id: str, candidate_id: str) -> dict:
        rows = self.store.list_candidates(complaint_id)
        row = next((c for c in rows if c["candidate_id"] == candidate_id), None)
        if row is None:
            raise ServiceError(404, "That duplicate candidate does not exist.")
        return row

    def confirm_candidate(self, complaint_id: str, candidate_id: str) -> dict:
        report = self.store.get_report(complaint_id)
        other = self.store.get_report(candidate_id)
        if report is None or other is None:
            raise ServiceError(404, "Report not found.")
        row = self._find_candidate(complaint_id, candidate_id)
        if row["decision"] == "confirmed":
            raise ServiceError(409, "This candidate is already confirmed.")
        if report.group_id == other.group_id:
            self._clear_flag(report)
            self.store.decide_candidate(complaint_id, candidate_id, "confirmed")
            return {"confirmed": True, "merged": 0}
        members = self.store.list_reports()
        group_a = [r for r in members if r.group_id == report.group_id]
        group_b = [r for r in members if r.group_id == other.group_id]
        older_a = min(group_a, key=lambda r: (r.created_at, r.id))
        older_b = min(group_b, key=lambda r: (r.created_at, r.id))
        if (older_a.created_at, older_a.id) <= (older_b.created_at, older_b.id):
            target_group, moved = report.group_id, group_b
        else:
            target_group, moved = other.group_id, group_a
        for r in moved:
            r.previous_group_id = r.group_id
            r.previous_link = r.link
            r.group_id = target_group
            r.link = "officer_merged"
            r.possible_duplicate_of = r.duplicate_score = None
        self._save(moved)
        self._clear_flag(report)
        self._clear_flag(other)
        self.store.decide_candidate(complaint_id, candidate_id, "confirmed")
        self._refresh(target_group)
        self._audit("officer", "confirm_merge", complaint_id, target_group,
                    {"candidate_id": candidate_id, "moved": [r.id for r in moved]})
        return {"confirmed": True, "merged": len(moved), "group_id": target_group}

    def reject_candidate(self, complaint_id: str, candidate_id: str) -> dict:
        row = self._find_candidate(complaint_id, candidate_id)
        if row["decision"] == "confirmed":
            raise ServiceError(409, "Undo the confirmed merge before rejecting it.")
        self.store.decide_candidate(complaint_id, candidate_id, "rejected")
        report, other = self.store.get_report(complaint_id), self.store.get_report(candidate_id)
        if report and other and report.possible_duplicate_of == other.group_id:
            self._clear_flag(report)
        self._audit("officer", "reject_candidate", complaint_id, other.group_id if other else "",
                    {"candidate_id": candidate_id})
        return {"rejected": True}

    # ------------------------------------------------------------------ moves
    def unmerge(self, report_id: str) -> dict:
        report = self.store.get_report(report_id)
        if report is None:
            raise ServiceError(404, "Report not found.")
        same = [r for r in self.store.list_reports() if r.group_id == report.group_id]
        if len(same) <= 1:
            raise ServiceError(409, "This report is already on its own.")
        old_group = report.group_id
        report.previous_group_id = old_group
        report.previous_link = report.link
        # the first report's id may BE the group id; it then needs a fresh one to leave
        report.group_id = report.id if report.id != old_group else f"{report.id}-{secrets.token_hex(2)}"
        report.link = "officer_unmerged"
        self._save([report])
        self.store.reset_confirmed_candidates(report.id)
        self._refresh(old_group, report.group_id)
        self._audit("officer", "unmerge", report.id, report.group_id, {"from": old_group})
        return {"unmerged": True, "group_id": report.group_id}

    def undo(self, report_id: str) -> dict:
        report = self.store.get_report(report_id)
        if report is None:
            raise ServiceError(404, "Report not found.")
        if report.previous_group_id is None:
            raise ServiceError(409, "There is nothing to undo for this report.")
        old_group = report.group_id
        report.group_id = report.previous_group_id
        report.link = report.previous_link or "new"
        report.previous_group_id = None
        report.previous_link = None
        self._save([report])
        self.store.reset_confirmed_candidates(report.id)
        self._refresh(old_group, report.group_id)
        self._audit("officer", "undo", report.id, report.group_id, {"from": old_group})
        return {"undone": True, "group_id": report.group_id, "link": report.link}

    def merge_groups(self, group_id: str, target_group_id: str) -> dict:
        if group_id == target_group_id:
            raise ServiceError(422, "Choose a different issue to merge into.")
        reports = self.store.list_reports()
        source = [r for r in reports if r.group_id == group_id]
        target = [r for r in reports if r.group_id == target_group_id]
        if not source or not target:
            raise ServiceError(404, "Issue not found.")
        for r in source:
            r.previous_group_id = r.group_id
            r.previous_link = r.link
            r.group_id = target_group_id
            r.link = "officer_merged"
            r.possible_duplicate_of = r.duplicate_score = None
        self._save(source)
        self._refresh(target_group_id)
        self._audit("officer", "merge_groups", "", target_group_id,
                    {"from": group_id, "moved": [r.id for r in source]})
        return {"merged": len(source), "group_id": target_group_id}

    def delete_report(self, report_id: str) -> dict:
        report = self.store.get_report(report_id)
        if report is None:
            raise ServiceError(404, "Report not found.")
        same = sorted([r for r in self.store.list_reports() if r.group_id == report.group_id],
                      key=lambda r: (r.created_at, r.id))
        if len(same) <= 1:
            raise ServiceError(409, "Only a duplicate in a merged issue can be deleted.")
        anchor = same[0]
        if report.id == anchor.id:
            raise ServiceError(409, "The first report of an issue cannot be deleted.")
        try:
            self.store.delete_report(report, anchor)
        except StoreError as exc:
            raise ServiceError(503, "The database is not available. Try again.") from exc
        self._refresh(anchor.group_id)
        self._audit("officer", "delete_duplicate", report_id, anchor.group_id)
        return {"deleted": True, "main_id": anchor.id}

    def set_status(self, group_id: str, status: str, note: str = "") -> dict:
        if status not in ALLOWED_STATUSES:
            raise ServiceError(422, "Choose a valid status.")
        note = (note or "").strip()[:300]
        reports = [r for r in self.store.list_reports() if r.group_id == group_id]
        if not reports:
            raise ServiceError(404, "Issue not found.")
        now = self._now()
        for r in reports:
            changed = r.status != status or bool(note)
            r.status = status
            if changed:
                entry = {"status": status, "at": _iso(now)}
                if note:
                    entry["note"] = note
                r.history.append(entry)
                r.updated_at = now
        self._save(reports)
        self._refresh(group_id)
        self._audit("officer", "set_status", "", group_id, {"status": status})
        return {"updated": len(reports), "status": status}

    # ------------------------------------------------------------------ keywords
    def _validate_keyword(self, word: str, category: str, severity: int) -> str:
        word = clean_text(word or "").lower()
        if not word or len(word) > 60:
            raise ServiceError(422, "Enter a keyword (1 to 60 characters).")
        if category not in classifier.CATEGORIES:
            raise ServiceError(422, "Choose a valid category.")
        if not isinstance(severity, int) or not 1 <= severity <= 10:
            raise ServiceError(422, "Severity must be between 1 and 10.")
        return word

    def _rescore_open(self) -> int:
        keywords = self._keywords()
        changed = []
        for r in self.store.list_reports():
            if r.status in CLOSED_STATUSES or not r.transcript:
                continue
            if self._apply(r, self._classify(r.transcript, keywords)):
                changed.append(r)
        if changed:
            self._save(changed)
            self._refresh(*(r.group_id for r in changed))
        return len(changed)

    def categories(self) -> list[dict]:
        return [{"id": name, **{k: v for k, v in spec.items() if k != "keywords"}}
                for name, spec in rules.CATEGORY_RULES.items()]

    def audit_logs(self) -> list[dict]:
        return self.store.list_audit_logs()

    def list_keywords(self) -> list[dict]:
        return self.store.list_keywords()

    def add_keyword(self, word: str, category: str, severity: int) -> dict:
        word = self._validate_keyword(word, category, severity)
        try:
            row = self.store.add_keyword(word, category, severity)
        except StoreError as exc:
            raise ServiceError(409, "That keyword already exists.") from exc
        self.store.add_audit({"at": _iso(self._now()), "action": "add", "keyword": row})
        rescored = self._rescore_open()
        return {**row, "rescored": rescored}

    def update_keyword(self, key: int, word: str, category: str, severity: int) -> dict:
        word = self._validate_keyword(word, category, severity)
        try:
            row = self.store.update_keyword(key, word, category, severity)
        except StoreError as exc:
            raise ServiceError(409, "That keyword already exists.") from exc
        if row is None:
            raise ServiceError(404, "Keyword not found.")
        self.store.add_audit({"at": _iso(self._now()), "action": "update", "keyword": row})
        rescored = self._rescore_open()
        return {**row, "rescored": rescored}

    def delete_keyword(self, key: int) -> dict:
        if not self.store.delete_keyword(key):
            raise ServiceError(404, "Keyword not found.")
        self.store.add_audit({"at": _iso(self._now()), "action": "delete", "id": key})
        rescored = self._rescore_open()
        return {"rescored": rescored}

    # ------------------------------------------------------------------ retries
    def reprocess_pending(self, limit: int = 50) -> int:
        """Retry pending/failed reports. Safe to call repeatedly (idempotent)."""
        processed = 0
        for r in self.store.pending_processing_reports()[:limit]:
            if not r.transcript.strip() and r.audio_path:
                try:
                    data = self.store.get_audio(r.audio_path)
                except StoreError as exc:
                    log.warning("Could not read audio for %s: %s", r.id, exc)
                    continue
                if not data:
                    r.processing_status = "failed"
                    self._save([r])
                    continue
                try:
                    text = clean_text(self._transcribe(data) or "")
                except ValueError as exc:
                    log.warning("Stored audio unreadable for %s: %s", r.id, exc)
                    r.processing_status = "failed"
                    self._save([r])
                    continue
                except Exception as exc:
                    log.warning("ASR still unavailable for %s: %s", r.id, exc)
                    continue
                if not text:
                    continue
                r.transcript = text
                if not r.original_transcript:
                    r.original_transcript = text
            if not r.transcript.strip():
                continue
            try:
                ok = self._process_report(r)
            except StoreError as exc:
                log.warning("Could not process %s: %s", r.id, exc)
                continue
            if ok:
                processed += 1
        return processed

    def translate_pending(self, limit: int = 5) -> bool:
        """Translate at most `limit` processed reports that have no English text yet."""
        did_any = False
        for _ in range(limit):
            report = self.store.next_untranslated(self._translate_skip)
            if report is None:
                break
            try:
                text = clean_text(self._translate(report.transcript) or "")
            except Exception as exc:
                log.warning("Translation unavailable: %s", exc)
                break
            if not text:
                self._translate_skip.add(report.id)
                continue
            report.text_en = text
            try:
                self._save([report])
            except ServiceError:
                break
            did_any = True
        return did_any
