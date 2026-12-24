"""All business rules. No web framework here, so it can be tested directly."""
import hashlib
import hmac
import logging
import secrets
import threading
from datetime import datetime, timedelta, timezone

import config
from core import classifier, scorer
from core.geo import in_nepal
from core.normalize import clean_text
from store import Report

log = logging.getLogger("ai-worker.service")

OPEN = {"submitted", "pending_processing", "under_review", "in_progress"}
OFFICER_STATUSES = {"under_review", "in_progress", "resolved", "rejected"}
ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


class ServiceError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status, self.detail = status, detail


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def iso(value: datetime) -> str:
    return value.isoformat().replace("+00:00", "Z")


class Service:
    def __init__(self, store, embed, clock=utcnow, translate=None):
        self.store, self._embed, self.now = store, embed, clock
        self._translate = translate
        self.lock = threading.RLock()
        self.pepper = config.PHONE_HASH_PEPPER or secrets.token_hex(32)
        self.passcode = config.OFFICER_PASSCODE or secrets.token_urlsafe(9)
        # SESSION STORE (move to Redis / database for production)
        self._otps: dict[str, dict] = {}
        self._sessions: dict[str, dict] = {}
        self._officer_failures: list[datetime] = []
        self._untranslatable: set[str] = set()

    # ------------------------------------------------------------ auth
    def send_otp(self, phone: str):
        if not (phone.startswith("+9779") and len(phone) == 14 and phone[1:].isdigit()):
            raise ServiceError(422, "Enter a 10-digit Nepali mobile number.")
        if config.OTP_MODE != "mock":
            raise ServiceError(503, "SMS sign-in is not set up yet.")
        # MOCK: send a random code through an SMS provider here instead of DEMO_OTP.
        self._otps[phone] = {"code": config.DEMO_OTP, "expires": self.now() + timedelta(minutes=5), "tries": 0}

    def verify_otp(self, phone: str, code: str) -> dict:
        with self.lock:
            otp = self._otps.get(phone)
            if not otp or self.now() > otp["expires"] or otp["tries"] >= 5:
                raise ServiceError(410, "The code has expired. Request a new one.")
            otp["tries"] += 1
            if not hmac.compare_digest(otp["code"].encode(), code.encode()):
                raise ServiceError(400, "Wrong code.")
            fallback = hmac.new(self.pepper.encode(), phone.encode(), hashlib.sha256).hexdigest()
            reporter = self.store.citizen_id(phone, fallback)  # before the code is used up
            del self._otps[phone]
            return {"token": self._session("citizen", reporter), "phone": phone}

    def officer_login(self, passcode: str) -> dict:
        with self.lock:
            cutoff = self.now() - timedelta(minutes=5)
            self._officer_failures = [t for t in self._officer_failures if t > cutoff]
            if len(self._officer_failures) >= 10:
                raise ServiceError(429, "Too many attempts. Wait five minutes.")
            if not hmac.compare_digest(passcode.encode(), self.passcode.encode()):
                self._officer_failures.append(self.now())
                raise ServiceError(401, "Wrong passcode.")
            return {"token": self._session("officer", "officer")}

    def _session(self, role: str, subject: str) -> str:
        token = secrets.token_urlsafe(32)
        self._sessions[token] = {"role": role, "subject": subject, "expires": self.now() + timedelta(hours=12)}
        return token

    def authorize(self, header: str, role: str) -> str:
        session = self._sessions.get(header.removeprefix("Bearer ").strip())
        if not session or session["expires"] < self.now():
            raise ServiceError(401, "Sign in again.")
        if session["role"] != role:
            raise ServiceError(403, "Not allowed for this account.")
        return session["subject"]

    # ------------------------------------------------------------ groups
    def _groups(self) -> dict[str, list[Report]]:
        groups: dict[str, list[Report]] = {}
        for r in sorted(self.store.list_reports(), key=lambda r: (r.created_at, r.id)):
            groups.setdefault(r.group_id, []).append(r)
        return groups  # members[0] is the anchor: the oldest report in the group

    def _matches(self, report) -> list[tuple[float, float, str]]:
        """Open groups this report may join, best first: (similarity, distance, group_id)."""
        found = []
        for group_id, members in self._groups().items():
            anchor = members[0]
            if anchor.status not in OPEN or anchor.id == report.id:
                continue
            hit = scorer.can_merge(report, anchor)
            if hit:
                found.append((hit[1], hit[0], group_id))
        return sorted(found, key=lambda m: (-m[0], m[1], m[2]))

    def _try_embed(self, text: str):
        try:
            return self._embed(text)
        except Exception as exc:  # keep the complaint; it just cannot auto-merge
            log.error("embedding failed: %s", type(exc).__name__)
            return None

    def _draft(self, transcript: str, lat, lng) -> Report:
        text = clean_text(transcript)
        if not 2 <= len(text) <= 5000:
            raise ServiceError(422, "Describe the issue in 2 to 5000 characters.")
        if lat is None or lng is None:
            raise ServiceError(422, "Place a pin on the map.")
        if not in_nepal(lat, lng):
            raise ServiceError(422, "The pin must be inside Nepal.")
        result = classifier.classify(text, self.store.list_keywords())
        now = self.now()
        return Report(id="", reporter_hash="", transcript=text, original_transcript=text,
                      lat=lat, lng=lng, address="", municipality="", ward="",
                      embedding=self._try_embed(text), status="submitted", pending_processing=False,
                      created_at=now, updated_at=now, group_id="", **result)

    # ------------------------------------------------------------ citizen
    def duplicates(self, transcript: str, lat, lng) -> list[dict]:
        draft = self._draft(transcript, lat, lng)
        with self.lock:
            groups = self._groups()
            return [{"id": (anchor := groups[g][0]).id, "description": anchor.transcript,
                     "status": anchor.status, "location": self._place(anchor),
                     "similarity": round(similarity, 4),
                     "reason": f"Same category, {distance:.0f} m away, {similarity:.0%} similar wording"}
                    for similarity, distance, g in self._matches(draft)[:3]]

    def submit(self, reporter: str, data: dict) -> dict:
        draft = self._draft(data["transcript"], data.get("lat"), data.get("lng"))
        with self.lock:
            draft.id = self._new_id()
            draft.reporter_hash = reporter
            draft.original_transcript = clean_text(data.get("original_transcript") or draft.transcript)
            for key in ("address", "municipality", "ward"):
                setattr(draft, key, clean_text(data.get(key) or "")[:200])
            # only a missing embedding leaves work to do; a typed-in transcript is complete
            draft.pending_processing = draft.embedding is None
            draft.status = "pending_processing" if draft.pending_processing else "submitted"

            # The citizen's answer picks among valid matches. It never bypasses the merge rule.
            matches = self._matches(draft)
            chosen = self.store.get_report(data.get("duplicate_of") or "")
            chosen_group = chosen.group_id if chosen else None
            if data.get("duplicate_choice") == "different":
                matches = [m for m in matches if m[2] != chosen_group]
                draft.declined_group = chosen_group or ""
            picked = None
            if data.get("duplicate_choice") == "same":
                picked = next((m for m in matches if m[2] == chosen_group), None)
            if picked:
                draft.group_id, draft.link = picked[2], "citizen"
            elif matches:
                draft.group_id, draft.link = matches[0][2], "auto"
            else:
                draft.group_id = "g_" + secrets.token_hex(6)
            if draft.link != "new":  # inherit the progress already made on this issue
                draft.status = self._groups()[draft.group_id][0].status
            draft.history = [{"status": draft.status, "at": iso(draft.created_at)}]
            self.store.add_report(draft)
            return {"id": draft.id, "status": draft.status, "submitted_at": iso(draft.created_at),
                    "location": self._place(draft), "processing_pending": draft.pending_processing}

    def _new_id(self) -> str:
        while True:
            value = "JA-" + "".join(secrets.choice(ID_ALPHABET) for _ in range(6))
            if not self.store.get_report(value) and not self.store.get_deleted(value):
                return value

    @staticmethod
    def _place(r: Report) -> str:
        parts = [r.address, f"Ward {r.ward}" if r.ward else "", r.municipality]
        return ", ".join(p for p in parts if p) or f"{r.lat:.3f}, {r.lng:.3f}"

    def mine(self, reporter: str) -> list[dict]:
        reports = {r.id: r for r in self.store.list_reports()}
        rows = [(r.created_at, {"id": r.id, "description": r.transcript, "location": self._place(r),
                                "status": r.status, "created_at": iso(r.created_at),
                                "municipality": r.municipality, "ward": r.ward})
                for r in reports.values() if r.reporter_hash == reporter]
        for gone in self.store.list_deleted():
            main = reports.get(gone.main_id)
            if gone.reporter_hash == reporter and main:
                rows.append((gone.created_at, {
                    "id": gone.id, "description": "Duplicate of an existing report", "location": self._place(main),
                    "status": main.status, "created_at": iso(gone.created_at),
                    "municipality": main.municipality, "ward": main.ward}))
        return [row for _, row in sorted(rows, key=lambda x: x[0], reverse=True)]

    def track(self, report_id: str) -> dict:
        """Public: never includes transcripts, phone numbers or names."""
        report_id = report_id.strip().upper()
        if not (len(report_id) == 9 and report_id.startswith("JA-") and set(report_id[3:]) <= set(ID_ALPHABET)):
            raise ServiceError(404, "No complaint with that Research ID.")
        r = self.store.get_report(report_id)
        created = r.created_at if r else None
        if not r:  # a deleted duplicate follows the report it duplicated
            gone = self.store.get_deleted(report_id)
            r = gone and self.store.get_report(gone.main_id)
            if not r:
                raise ServiceError(404, "No complaint with that Research ID.")
            created = gone.created_at
        return {"id": report_id, "status": r.status, "location": self._place(r),
                "created_at": iso(created), "updated_at": iso(r.updated_at), "history": r.history}

    def public_stats(self) -> dict:
        late = self.now() - timedelta(days=config.DELAY_DAYS)
        reports = self.store.list_reports()
        completed = sum(r.status == "resolved" for r in reports)
        delayed = sum(r.status in OPEN and r.created_at < late for r in reports)
        unaddressed = sum(r.status in OPEN and r.created_at >= late for r in reports)
        return {"completed": completed, "delayed": delayed, "unaddressed": unaddressed,
                "total": completed + delayed + unaddressed, "updated_at": iso(self.now())}

    # ------------------------------------------------------------ officer
    def translate_pending(self) -> bool:
        """Translate one waiting report. Returns True if it did some work."""
        if self._translate is None:
            return False
        with self.lock:
            report = self.store.next_untranslated(self._untranslatable)
        if report is None:
            return False
        try:
            english = self._translate(report.transcript)  # slow, so outside the lock
        except Exception:
            self._untranslatable.add(report.id)  # do not let one report block the rest
            raise
        with self.lock:
            report = self.store.get_report(report.id)  # it may have changed meanwhile
            if report:
                report.text_en = english or report.transcript
                if report.needs_review and report.status in OPEN:
                    self._apply_keywords(report, self.store.list_keywords())
                self.store.save_reports([report])
        return True

    def reprocess_pending(self) -> int:
        """Retry reports saved while the embedding model was unavailable, then auto-merge them."""
        with self.lock:
            waiting = [(r.id, r.transcript) for r in self.store.pending_embeddings()]
        done = 0
        for report_id, text in waiting:
            vector = self._try_embed(text)
            if vector is None:
                break  # the model is still unavailable
            with self.lock:
                report = self.store.get_report(report_id)
                if not report:
                    continue
                report.embedding, report.pending_processing = vector, False
                if report.status == "pending_processing":
                    report.status = "submitted"
                groups = self._groups()
                if report.link == "new" and report.status in OPEN and len(groups[report.group_id]) == 1:
                    for _, _, group_id in self._matches(report):
                        anchor = groups[group_id][0]
                        older = (anchor.created_at, anchor.id) < (report.created_at, report.id)
                        if older and group_id != report.declined_group:
                            report.group_id, report.link = group_id, "auto"
                            report.status = anchor.status
                            break
                self.store.save_reports([report])
                done += 1
        return done

    @staticmethod
    def _apply_keywords(r: Report, keywords: list[dict]):
        """Original words decide. The translation is used only if they match nothing."""
        result = classifier.classify(r.transcript, keywords)
        if result["needs_review"] and r.text_en:
            result = classifier.classify(r.text_en, keywords)
        r.category, r.severity = result["category"], result["severity"]
        r.matched, r.needs_review = result["matched"], result["needs_review"]

    @staticmethod
    def level(severity: int) -> str:
        if severity >= config.URGENT_SEVERITY:
            return "high"
        return "medium" if severity >= 5 else "low"

    def parameters(self) -> dict:
        return {"radius_m": config.CLUSTER_RADIUS_M, "similarity_threshold": config.SIMILARITY_THRESHOLD,
                "crowd_step": config.CROWD_STEP, "crowd_cap": config.CROWD_MULTIPLIER_CAP,
                "urgent_severity": config.URGENT_SEVERITY, "delay_days": config.DELAY_DAYS}

    def _summarise(self, group_id: str, members: list[Report], deleted: list) -> dict:
        anchor = members[0]
        lead = max(members, key=lambda r: r.severity)  # first (oldest) wins a tie
        severity = lead.severity
        ids = {r.id for r in members}
        gone = [d for d in deleted if d.main_id in ids]
        reporters = len({r.reporter_hash for r in members} | {d.reporter_hash for d in gone})
        rows = []
        for r in members:
            distance, similarity = scorer.compare(r, anchor)
            rows.append({
                "id": r.id, "transcript": r.transcript, "original_transcript": r.original_transcript,
                "text_en": r.text_en, "level": self.level(r.severity), "category": r.category, "severity": r.severity,
                "matched": r.matched, "needs_review": r.needs_review, "status": r.status,
                "place": self._place(r), "lat": r.lat, "lng": r.lng, "created_at": iso(r.created_at),
                "link": r.link, "is_anchor": r.id == anchor.id, "can_undo": r.previous_group_id is not None,
                "distance_m": round(distance, 1),
                "similarity": None if similarity is None else round(similarity, 4),
                "reporter": r.reporter_hash[:6],
            })
        return {
            "group_id": group_id, "category": lead.category, "severity": severity,
            "urgent": severity >= config.URGENT_SEVERITY, "level": self.level(severity), "reporters": reporters,
            "report_count": len(members), "deleted_count": len(gone), "multiplier": scorer.crowd_multiplier(reporters),
            "score": scorer.priority_score(severity, reporters), "status": anchor.status,
            "centroid": {"lat": round(sum(r.lat for r in members) / len(members), 6),
                         "lng": round(sum(r.lng for r in members) / len(members), 6)},
            "place": self._place(anchor), "headline": lead.transcript,
            "oldest_at": iso(anchor.created_at), "members": rows,
        }

    def queue(self, closed: bool = False) -> dict:
        with self.lock:
            deleted = self.store.list_deleted()
            rows = [self._summarise(g, m, deleted) for g, m in self._groups().items()
                    if (m[0].status in OPEN) != closed]
        rows.sort(key=scorer.sort_key)
        for rank, row in enumerate(rows, 1):
            row["rank"] = rank
        return {"groups": rows, "parameters": self.parameters(), "generated_at": iso(self.now())}

    def _require(self, report_id: str) -> Report:
        report = self.store.get_report(report_id)
        if not report:
            raise ServiceError(404, "Report not found.")
        return report

    def _move(self, report: Report, group_id: str, link: str):
        report.previous_group_id, report.group_id, report.link = report.group_id, group_id, link
        report.updated_at = self.now()

    def delete_duplicate(self, report_id: str):
        """Permanent. Only a later copy inside a merged issue can be deleted."""
        with self.lock:
            report = self._require(report_id)
            members = self._groups()[report.group_id]
            if len(members) < 2:
                raise ServiceError(409, "This report is not merged with anything, so it is not a duplicate.")
            if members[0].id == report.id:
                raise ServiceError(409, "This is the first report of the issue. Delete the later copies instead.")
            self.store.delete_report(report, members[0])

    def unmerge(self, report_id: str):
        """Only this report leaves. Everyone else stays grouped."""
        with self.lock:
            report = self._require(report_id)
            if len(self._groups()[report.group_id]) < 2:
                raise ServiceError(409, "This report is not merged with anything.")
            self._move(report, "g_" + secrets.token_hex(6), "officer_unmerged")
            self.store.save_reports([report])

    def merge(self, source_group: str, target_group: str):
        """Officer decision: allowed even when the automatic rule would not merge."""
        with self.lock:
            groups = self._groups()
            if source_group == target_group or source_group not in groups or target_group not in groups:
                raise ServiceError(409, "That issue changed. Refresh and try again.")
            source, target = groups[source_group], groups[target_group]
            if source[0].status not in OPEN or target[0].status not in OPEN:
                raise ServiceError(409, "Reopen the issue before merging.")
            status = target[0].status
            for report in source:
                self._set(report, status)
                self._move(report, target_group, "officer_merged")
            self.store.save_reports(source)

    def undo(self, report_id: str):
        with self.lock:
            report = self._require(report_id)
            previous = report.previous_group_id
            if previous is None:
                raise ServiceError(409, "Nothing to undo.")
            members = self._groups().get(previous)
            if members:
                self._set(report, members[0].status)
            self._move(report, previous, "auto")
            report.previous_group_id = None
            self.store.save_reports([report])

    def _set(self, report: Report, status: str, note: str = ""):
        if report.status == status and not note:
            return
        report.status, report.updated_at = status, self.now()
        entry = {"status": status, "at": iso(report.updated_at)}
        if note:
            entry["note"] = report.note = note
        report.history.append(entry)

    def set_status(self, group_id: str, status: str, note: str = ""):
        if status not in OFFICER_STATUSES:
            raise ServiceError(422, "Unknown status.")
        with self.lock:
            members = self._groups().get(group_id)
            if not members:
                raise ServiceError(404, "That issue changed. Refresh and try again.")
            for report in members:
                self._set(report, status, clean_text(note)[:300])  # note is shown to citizens
            self.store.save_reports(members)

    # ------------------------------------------------------------ keywords
    def keywords(self) -> list[dict]:
        return sorted(self.store.list_keywords(), key=lambda k: (-k["severity"], k["category"], k["word"]))

    def _check_keyword(self, word: str, category: str, severity: int, ignore: int | None = None) -> str:
        word = clean_text(word).lower()
        if not 2 <= len(word) <= 60:
            raise ServiceError(422, "A keyword needs 2 to 60 characters.")
        if category not in classifier.CATEGORIES:
            raise ServiceError(422, "Unknown category.")
        if not 1 <= severity <= 10:
            raise ServiceError(422, "Severity must be 1 to 10.")
        if any(clean_text(k["word"]).lower() == word and k["id"] != ignore for k in self.store.list_keywords()):
            raise ServiceError(409, f"“{word}” is already in the list.")
        return word

    def _rescore(self) -> int:
        """Apply the new keyword list to open reports. Grouping is left as it is."""
        keywords, changed = self.store.list_keywords(), 0
        updated = []
        for r in self.store.list_reports():
            if r.status not in OPEN:
                continue
            before = (r.category, r.severity)
            self._apply_keywords(r, keywords)
            changed += before != (r.category, r.severity)
            updated.append(r)
        self.store.save_reports(updated)
        return changed

    def add_keyword(self, word: str, category: str, severity: int) -> dict:
        with self.lock:
            word = self._check_keyword(word, category, severity)
            row = self.store.add_keyword(word, category, severity)
            self.store.add_audit({"at": iso(self.now()), "action": "add", "after": row})
            return {"keyword": row, "rescored": self._rescore()}

    def update_keyword(self, key: int, word: str, category: str, severity: int) -> dict:
        with self.lock:
            word = self._check_keyword(word, category, severity, ignore=key)
            row = self.store.update_keyword(key, word, category, severity)
            if not row:
                raise ServiceError(404, "Keyword not found.")
            self.store.add_audit({"at": iso(self.now()), "action": "update", "after": row})
            return {"keyword": row, "rescored": self._rescore()}

    def delete_keyword(self, key: int) -> dict:
        with self.lock:
            if not self.store.delete_keyword(key):
                raise ServiceError(404, "Keyword not found.")
            self.store.add_audit({"at": iso(self.now()), "action": "delete", "id": key})
            return {"rescored": self._rescore()}
