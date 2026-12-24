"""Business rules of JanAawaz. main.py handles HTTP; store.py handles storage.

A report is never merged when it is submitted. AI only proposes duplicate
candidates; an authorised officer confirms or rejects every merge.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Callable, Optional

import config
from core import classifier, scorer
from core.geo import in_nepal
from core.normalize import clean_text
from store import Report, StoreError, parse_time

log = logging.getLogger("janaawaz.service")

PHONE_RE = re.compile(r"^9[678]\d{8}$")
AUDIO_KEY_RE = re.compile(r"^audio/[0-9a-f]{32}\.(webm|ogg|mp3|m4a|mp4|wav)$")
MOCK_OTP = "111111"
SESSION_HOURS = 12
OPEN_STATUSES = ("submitted", "under_review", "in_progress")
CLOSED_STATUSES = ("resolved", "rejected")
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


def _place(report: Report) -> str:
    ward = f"Ward {report.ward}" if report.ward else ""
    parts = [p for p in (report.address.strip(), ward, report.municipality.strip()) if p]
    return ", ".join(parts) or f"{report.lat:.4f}, {report.lng:.4f}"


class Service:
    def __init__(self, store, *, transcribe: Optional[Callable[[bytes], str]] = None,
                 embed: Optional[Callable[[str], Optional[list[float]]]] = None,
                 translate: Optional[Callable[[str], str]] = None,
                 now: Optional[Callable[[], datetime]] = None,
                 random: Optional[Callable[[int], str]] = None):
        self.store = store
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

    def _classify(self, transcript: str) -> dict:
        return classifier.classify(transcript, self._keywords())

    def _anchors(self) -> dict[str, Report]:
        groups: dict[str, list[Report]] = {}
        for r in self.store.list_reports():
            if r.status in CLOSED_STATUSES:
                continue
            groups.setdefault(r.group_id, []).append(r)
        return {group: min(members, key=lambda r: (r.created_at, r.id))
                for group, members in groups.items()}

    def _matches(self, report: Report) -> list[dict]:
        """Duplicate candidates for a report, best similarity first. Never merges."""
        matches = []
        for group, anchor in self._anchors().items():
            if group == report.group_id or anchor.id == report.id:
                continue
            result = scorer.match_candidate(report, anchor)
            if result is None:
                continue
            distance, similarity = result
            matches.append({"id": anchor.id, "report": anchor,
                            "distance_m": round(distance, 1),
                            "similarity": round(similarity, 4)})
        matches.sort(key=lambda m: (-m["similarity"], m["distance_m"], m["id"]))
        return matches

    def _reason(self, match: dict) -> str:
        metres = int(round(match["distance_m"]))
        percent = round(match["similarity"] * 100)
        return f"Same category, {metres} m away, {percent}% similar wording"

    def _candidate_payload(self, report: Report, duplicate_of: Optional[str],
                           duplicate_choice: Optional[str]) -> list[dict]:
        matches = self._matches(report)
        payload = [{
            "id": m["id"], "similarity": m["similarity"], "distance_m": m["distance_m"],
            "citizen_choice": duplicate_choice if duplicate_of == m["id"] else None,
        } for m in matches]
        if duplicate_of and duplicate_choice in ("same", "different") \
                and not any(p["id"] == duplicate_of for p in payload):
            other = self.store.get_report(duplicate_of)
            if other and other.id != report.id:
                distance = scorer.compare(report, other)[0]
                payload.append({"id": other.id, "similarity": None,
                                "distance_m": round(distance, 1),
                                "citizen_choice": duplicate_choice})
        return payload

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
                "similarity": match["similarity"],
                "reason": self._reason(match),
            })
        return out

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
        info = self._classify(transcript) if transcript else {
            "category": "other", "severity": classifier.NO_MATCH_SEVERITY,
            "matched": [], "needs_review": True,
        }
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
        )
        report.group_id = report.id
        # Save before any AI result, so the report and its Research ID survive failures.
        try:
            self.store.add_report(report)
        except StoreError as exc:
            raise ServiceError(503, "The database is not available. Try again.") from exc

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
        info = self._classify(text)
        report.category = info["category"]
        report.severity = info["severity"]
        report.matched = info["matched"]
        report.needs_review = info["needs_review"]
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
        self._save([report])
        payload = self._candidate_payload(report, duplicate_of, duplicate_choice)
        if payload:
            try:
                self.store.save_candidates(report.id, payload)
            except StoreError as exc:
                log.warning("Could not save candidates for %s: %s", report.id, exc)
        return True

    def my_complaints(self, phone: str) -> list[dict]:
        reporter = self._reporter(phone)
        items = []
        for r in sorted(self.store.list_reports(), key=lambda x: x.created_at, reverse=True):
            if r.reporter_hash != reporter:
                continue
            items.append({"id": r.id, "description": r.transcript, "location": _place(r),
                          "status": _display_status(r), "created_at": _iso(r.created_at),
                          "municipality": r.municipality, "ward": r.ward})
        for gone in self.store.list_deleted():
            if gone.reporter_hash != reporter:
                continue
            main = self.store.get_report(gone.main_id)
            items.append({"id": gone.id, "description": "", "location": _place(main) if main else "",
                          "status": _display_status(main) if main else "submitted",
                          "created_at": _iso(gone.created_at)})
        items.sort(key=lambda x: x["created_at"], reverse=True)
        return items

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
        return {"id": report.id, "status": _display_status(report),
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
    def _level(self, severity: int) -> str:
        if severity >= config.URGENT_SEVERITY:
            return "high"
        return "medium" if severity >= 5 else "low"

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
            severity = max(r.severity for r in members)
            reporters = {r.reporter_hash for r in members}
            gone_here = deleted_by_group.get(group_id, [])
            for gone in gone_here:
                reporters.add(gone.reporter_hash)
            unique = len(reporters)
            score = scorer.priority_score(severity, unique)
            level = self._level(severity)
            status = anchor.status
            places = [_place(r) for r in members]
            # average centre
            centroid = {"lat": round(sum(r.lat for r in members) / len(members), 6),
                        "lng": round(sum(r.lng for r in members) / len(members), 6)}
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
                        },
                    })
                if r.id == anchor.id:
                    distance = 0.0
                    similarity = 1.0
                else:
                    distance, similarity = scorer.compare(r, anchor)
                    distance = round(distance, 1)
                    similarity = round(similarity, 4) if similarity is not None else None
                out_members.append({
                    "id": r.id, "transcript": r.transcript,
                    "original_transcript": r.original_transcript,
                    "text_en": r.text_en, "level": self._level(r.severity),
                    "category": r.category, "severity": r.severity, "matched": r.matched,
                    "needs_review": r.needs_review, "status": _display_status(r),
                    "processing_status": r.processing_status,
                    "has_audio": bool(r.audio_path),
                    "place": _place(r), "lat": r.lat, "lng": r.lng,
                    "created_at": _iso(r.created_at), "link": r.link,
                    "is_anchor": r.id == anchor.id,
                    "can_undo": r.previous_group_id is not None,
                    "distance_m": distance, "similarity": similarity,
                    "reporter": r.reporter_hash[:8],
                    "candidates": cand_out,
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
                "severity": severity, "urgent": severity >= config.URGENT_SEVERITY,
                "level": level, "reporters": unique, "report_count": len(members),
                "deleted_count": len(gone_list),
                "multiplier": scorer.crowd_multiplier(unique), "score": score,
                "status": status, "centroid": centroid, "place": places[0],
                "headline": anchor.transcript[:90], "oldest_at": _iso(anchor.created_at),
                "members": out_members,
                "sort": (anchor.created_at, group_id),
            })
        result.sort(key=lambda g: scorer.sort_key({
            "level": g["level"], "score": g["score"], "severity": g["severity"],
            "reporters": g["reporters"], "oldest_at": g["oldest_at"], "group_id": g["group_id"],
        }))
        for index, group in enumerate(result, start=1):
            group["rank"] = index
            group.pop("sort", None)
        return {
            "groups": result,
            "parameters": {
                "radius_m": config.CLUSTER_RADIUS_M,
                "similarity_threshold": config.SIMILARITY_THRESHOLD,
                "crowd_step": config.CROWD_STEP,
                "crowd_cap": config.CROWD_MULTIPLIER_CAP,
                "urgent_severity": config.URGENT_SEVERITY,
                "delay_days": config.DELAY_DAYS,
            },
            "generated_at": _iso(self._now()),
        }

    # ------------------------------------------------------------------ candidates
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
        self._save(moved)
        self.store.decide_candidate(complaint_id, candidate_id, "confirmed")
        return {"confirmed": True, "merged": len(moved), "group_id": target_group}

    def reject_candidate(self, complaint_id: str, candidate_id: str) -> dict:
        row = self._find_candidate(complaint_id, candidate_id)
        if row["decision"] == "confirmed":
            raise ServiceError(409, "Undo the confirmed merge before rejecting it.")
        self.store.decide_candidate(complaint_id, candidate_id, "rejected")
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
        report.group_id = report.id
        report.link = "officer_unmerged"
        self._save([report])
        return {"unmerged": True, "group_id": report.group_id}

    def undo(self, report_id: str) -> dict:
        report = self.store.get_report(report_id)
        if report is None:
            raise ServiceError(404, "Report not found.")
        if report.previous_group_id is None:
            raise ServiceError(409, "There is nothing to undo for this report.")
        report.group_id = report.previous_group_id
        report.link = report.previous_link or "new"
        report.previous_group_id = None
        report.previous_link = None
        self._save([report])
        self.store.reset_confirmed_candidates(report.id)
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
        self._save(source)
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
            info = classifier.classify(r.transcript, keywords)
            if (r.category, r.severity, r.matched, r.needs_review) != (
                    info["category"], info["severity"], info["matched"], info["needs_review"]):
                r.category = info["category"]
                r.severity = info["severity"]
                r.matched = info["matched"]
                r.needs_review = info["needs_review"]
                changed.append(r)
        if changed:
            self._save(changed)
        return len(changed)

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
