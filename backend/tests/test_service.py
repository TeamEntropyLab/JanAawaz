"""Run from backend/:  python -m unittest discover tests     (needs no models or network)"""
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import config
from core import rules
from schemas import Complaint
from service import Service, ServiceError, _display_status, normalize_phone
from store import MemoryStore


def make_complaint(transcript="pothole near the school", **overrides):
    data = {
        "transcript": transcript, "original_transcript": None, "pending_processing": False,
        "audio_key": None, "address": "", "municipality": "Kathmandu", "ward": "5",
        "lat": 27.7172, "lng": 85.3240, "duplicate_choice": None, "duplicate_of": None,
    }
    data.update(overrides)
    return Complaint(**data)


class Base(unittest.TestCase):
    def setUp(self):
        self.clock = datetime(2026, 12, 24, 10, 0, tzinfo=timezone.utc)
        self.patches = [
            patch.object(config, "OTP_MODE", "mock"),
            patch.object(config, "API_KEY", "test-key"),
            patch.object(config, "OFFICER_PASSCODE", "officer-pass"),
            patch.object(config, "DELAY_DAYS", 7),
        ]
        for p in self.patches:
            p.start()
        self.store = MemoryStore()
        self.embed_calls = []
        self.transcribe = lambda data: "pothole on road"
        self.embedding = lambda text: [1.0, 0.0]
        self.translated = lambda text: "translated: " + text
        self.service = Service(
            self.store, transcribe=lambda data: self.transcribe(data),
            embed=lambda text: self._embed(text), translate=lambda text: self.translated(text),
            now=lambda: self.clock,
        )

    def tearDown(self):
        for p in reversed(self.patches):
            p.stop()

    def _embed(self, text):
        self.embed_calls.append(text)
        result = self.embedding(text)
        if isinstance(result, Exception):
            raise result
        return result

    def login(self, phone="9812345678"):
        return self.service.verify_otp(phone, "111111")["token"]

    def officer(self):
        return self.service.login_officer("officer-pass")["token"]

    def submit(self, transcript="pothole near the school", phone="9812345678", **kw):
        token = self.login(phone)
        body = make_complaint(transcript, **kw)
        return self.service.submit(self.service.citizen_session(token), body)


class OtpTests(Base):
    def test_universal_mock_otp_without_send(self):
        for raw, expected in [("9812345678", "+9779812345678"), ("+9779812345678", "+9779812345678"),
                              ("9779812345678", "+9779812345678"), ("98123-45678", "+9779812345678")]:
            result = self.service.verify_otp(raw, "111111")
            self.assertEqual(result["phone"], expected)
            self.assertTrue(result["token"])

    def test_valid_prefixes(self):
        for number in ("9612345678", "9712345678", "9812345678"):
            self.assertEqual(normalize_phone(number), "+977" + number)

    def test_invalid_phone_rejected(self):
        for bad in ("12345", "8812345678", "981234567", "98123456789", ""):
            with self.assertRaises(ServiceError) as err:
                normalize_phone(bad)
            self.assertEqual(err.exception.status, 422)

    def test_wrong_code_rejected(self):
        with self.assertRaises(ServiceError) as err:
            self.service.verify_otp("9812345678", "000000")
        self.assertEqual(err.exception.status, 400)

    def test_demo_otp_variable_is_gone(self):
        self.assertFalse(hasattr(config, "DEMO_OTP"))

    def test_non_mock_mode_rejects(self):
        with patch.object(config, "OTP_MODE", ""):
            with self.assertRaises(ServiceError) as err:
                self.service.send_otp("9812345678")
            self.assertEqual(err.exception.status, 503)
            with self.assertRaises(ServiceError) as err:
                self.service.verify_otp("9812345678", "111111")
            self.assertEqual(err.exception.status, 503)

    def test_sessions_are_separate_and_expire(self):
        token_a = self.login("9812345678")
        token_b = self.login("9800000001")
        self.assertNotEqual(token_a, token_b)
        self.assertEqual(self.service.citizen_session(token_a), "+9779812345678")
        self.clock += timedelta(hours=11, minutes=59)
        self.assertEqual(self.service.citizen_session(token_b), "+9779800000001")
        self.clock += timedelta(minutes=2)
        with self.assertRaises(ServiceError) as err:
            self.service.citizen_session(token_a)
        self.assertEqual(err.exception.status, 401)

    def test_sessions_lost_on_new_service(self):
        token = self.login()
        fresh = Service(self.store, now=lambda: self.clock)
        with self.assertRaises(ServiceError):
            fresh.citizen_session(token)


class OfficerAuthTests(Base):
    def test_passcode_login_and_rate_limit(self):
        token = self.service.login_officer("officer-pass")["token"]
        self.service.officer_session(token)
        for _ in range(10):
            with self.assertRaises(ServiceError) as err:
                self.service.login_officer("wrong")
            self.assertIn(err.exception.status, (401, 429))
        with self.assertRaises(ServiceError) as err:
            self.service.login_officer("officer-pass")
        self.assertEqual(err.exception.status, 429)
        self.clock += timedelta(minutes=6)
        self.assertTrue(self.service.login_officer("officer-pass")["token"])

    def test_citizen_token_not_officer(self):
        token = self.login()
        with self.assertRaises(ServiceError) as err:
            self.service.officer_session(token)
        self.assertEqual(err.exception.status, 401)


class ManualReviewBase(Base):
    """Auto-merge switched off, so matches wait for an officer."""

    def setUp(self):
        super().setUp()
        p = patch.dict(rules.MERGE, {"auto_threshold": 1.01})
        p.start()
        self.addCleanup(p.stop)


class SubmitAndCandidateTests(ManualReviewBase):
    def test_below_auto_threshold_only_saves_candidate(self):
        first = self.submit("pothole near the school")
        second = self.submit("pothole near school again")
        first_report = self.store.get_report(first["id"])
        second_report = self.store.get_report(second["id"])
        self.assertEqual(second_report.group_id, second["id"])
        self.assertEqual(second_report.link, "new")
        self.assertEqual(first_report.group_id, first["id"])
        rows = self.store.list_candidates(second["id"])
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["candidate_id"], first["id"])
        self.assertGreaterEqual(rows[0]["similarity"], 0.72)
        self.assertEqual(rows[0]["decision"], "pending")
        self.assertEqual(second_report.status, "submitted")
        self.assertEqual(second_report.processing_status, "processed")
        self.assertFalse(second["processing_pending"])

    def test_citizen_choice_is_only_a_signal(self):
        first = self.submit("pothole near the school")
        second = self.submit("pothole near school again", duplicate_choice="same",
                             duplicate_of=first["id"])
        rows = self.store.list_candidates(second["id"])
        self.assertEqual(rows[0]["citizen_choice"], "same")
        self.assertEqual(rows[0]["decision"], "pending")
        self.assertEqual(self.store.get_report(second["id"]).group_id, second["id"])
        # a "same" answer never moves the report
        self.assertEqual(len([r for r in self.store.list_reports()
                              if r.group_id == first["id"]]), 1)

    def test_citizen_different_saved_but_no_merge(self):
        first = self.submit("pothole near the school")
        second = self.submit("pothole near school again", duplicate_choice="different",
                             duplicate_of=first["id"])
        rows = self.store.list_candidates(second["id"])
        self.assertEqual(rows[0]["citizen_choice"], "different")
        self.assertEqual(self.store.get_report(second["id"]).group_id, second["id"])

    def test_duplicate_choice_for_unmatched_report_still_recorded(self):
        first = self.submit("pothole near the school")
        self.embedding = lambda text: [0.0, 1.0] if "second" in text else [1.0, 0.0]
        # ensure different category so no automatic match
        second = self.submit("garbage second", duplicate_choice="same", duplicate_of=first["id"])
        rows = self.store.list_candidates(second["id"])
        found = [r for r in rows if r["candidate_id"] == first["id"]]
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0]["citizen_choice"], "same")
        self.assertIsNone(found[0]["similarity"])

    def test_different_category_no_candidate(self):
        self.submit("pothole near the school")
        second = self.submit("garbage pile")
        self.assertEqual(self.store.list_candidates(second["id"]), [])

    def test_far_away_no_candidate(self):
        self.submit("pothole near the school", lat=27.7172, lng=85.3240)
        second = self.submit("pothole near the school", lat=27.7500, lng=85.4000)
        self.assertEqual(self.store.list_candidates(second["id"]), [])

    def test_inside_nepal_required(self):
        token = self.login()
        phone = self.service.citizen_session(token)
        body = make_complaint(lat=28.6139, lng=77.2090)  # Delhi
        with self.assertRaises(ServiceError) as err:
            self.service.submit(phone, body)
        self.assertEqual(err.exception.status, 422)

    def test_transcript_required_without_audio(self):
        token = self.login()
        with self.assertRaises(ServiceError) as err:
            self.service.submit(self.service.citizen_session(token), make_complaint("   "))
        self.assertEqual(err.exception.status, 422)

    def test_invalid_audio_key_rejected(self):
        token = self.login()
        body = make_complaint("", audio_key="../../etc/passwd")
        with self.assertRaises(ServiceError) as err:
            self.service.submit(self.service.citizen_session(token), body)
        self.assertEqual(err.exception.status, 422)

    def test_original_transcript_preserved(self):
        result = self.submit("pothole road", original_transcript="original Nepali words")
        report = self.store.get_report(result["id"])
        self.assertEqual(report.transcript, "pothole road")
        self.assertEqual(report.original_transcript, "original Nepali words")

    def test_embedding_failure_saves_report_pending(self):
        def fail(text):
            raise RuntimeError("model offline")
        self.embedding = fail
        result = self.submit("pothole near the school")
        report = self.store.get_report(result["id"])
        self.assertEqual(report.processing_status, "pending_processing")
        self.assertEqual(report.status, "submitted")
        self.assertEqual(_display_status(report), "pending_processing")
        self.assertTrue(result["processing_pending"])
        self.assertEqual(result["status"], "pending_processing")
        self.assertEqual(self.store.list_candidates(result["id"]), [])
        # soon as the model is back, retry processes idempotently
        self.embedding = lambda text: [1.0, 0.0]
        self.assertEqual(self.service.reprocess_pending(), 1)
        self.assertEqual(self.store.get_report(result["id"]).processing_status, "processed")
        self.assertEqual(self.service.reprocess_pending(), 0)

    def test_duplicates_endpoint_read_only(self):
        first = self.submit("pothole near the school")
        before = len(self.store.list_candidates())
        out = self.service.duplicates("pothole near school again", 27.7173, 85.3241)
        self.assertEqual(len(out), 1)
        self.assertEqual(out[0]["id"], first["id"])
        self.assertIn("similarity", out[0])
        self.assertIn("reason", out[0])
        self.assertEqual(len(self.store.list_candidates()), before)

    def test_duplicates_embedding_failure_returns_empty(self):
        self.embedding = lambda text: (_ for _ in ()).throw(RuntimeError("down"))
        self.assertEqual(self.service.duplicates("pothole", 27.7172, 85.3240), [])


class CandidateDecisionTests(ManualReviewBase):
    def two_reports(self):
        first = self.submit("pothole near the school")
        self.clock += timedelta(minutes=1)
        second = self.submit("pothole near school again")
        return first["id"], second["id"]

    def test_confirm_merges_newer_into_older(self):
        first, second = self.two_reports()
        self.service.confirm_candidate(second, first)
        r1 = self.store.get_report(first)
        r2 = self.store.get_report(second)
        self.assertEqual(r2.group_id, first)
        self.assertEqual(r2.link, "officer_merged")
        self.assertEqual(r2.previous_group_id, second)
        self.assertEqual(r1.group_id, first)
        rows = self.store.list_candidates(second)
        self.assertEqual(rows[0]["decision"], "confirmed")
        # both tracking IDs still resolve
        self.assertEqual(self.service.track(first)["id"], first)
        self.assertEqual(self.service.track(second)["id"], second)

    def test_confirm_twice_conflict(self):
        first, second = self.two_reports()
        self.service.confirm_candidate(second, first)
        with self.assertRaises(ServiceError) as err:
            self.service.confirm_candidate(second, first)
        self.assertEqual(err.exception.status, 409)

    def test_confirm_unknown_candidate_404(self):
        first, second = self.two_reports()
        with self.assertRaises(ServiceError) as err:
            self.service.confirm_candidate(second, "JA-NOPE00")
        self.assertEqual(err.exception.status, 404)

    def test_reject_does_not_merge(self):
        first, second = self.two_reports()
        self.service.reject_candidate(second, first)
        self.assertEqual(self.store.get_report(second).group_id, second)
        rows = self.store.list_candidates(second)
        self.assertEqual(rows[0]["decision"], "rejected")

    def test_reject_confirmed_conflict(self):
        first, second = self.two_reports()
        self.service.confirm_candidate(second, first)
        with self.assertRaises(ServiceError) as err:
            self.service.reject_candidate(second, first)
        self.assertEqual(err.exception.status, 409)

    def test_undo_restores_group_link_and_candidate(self):
        first, second = self.two_reports()
        self.service.confirm_candidate(second, first)
        self.service.undo(second)
        r2 = self.store.get_report(second)
        self.assertEqual(r2.group_id, second)
        self.assertEqual(r2.link, "new")
        self.assertIsNone(r2.previous_group_id)
        self.assertIsNone(r2.previous_link)
        self.assertEqual(self.store.list_candidates(second)[0]["decision"], "pending")

    def test_undo_without_move_conflict(self):
        first, _ = self.two_reports()
        with self.assertRaises(ServiceError) as err:
            self.service.undo(first)
        self.assertEqual(err.exception.status, 409)

    def test_unmerge_and_undo(self):
        first, second = self.two_reports()
        self.service.confirm_candidate(second, first)
        self.service.unmerge(second)
        r2 = self.store.get_report(second)
        self.assertEqual(r2.group_id, second)
        self.assertEqual(r2.link, "officer_unmerged")
        self.assertEqual(r2.previous_group_id, first)
        self.service.undo(second)
        self.assertEqual(self.store.get_report(second).group_id, first)

    def test_unmerge_single_conflict(self):
        first, _ = self.two_reports()
        with self.assertRaises(ServiceError) as err:
            self.service.unmerge(first)
        self.assertEqual(err.exception.status, 409)

    def test_manual_merge(self):
        first, second = self.two_reports()
        self.service.merge_groups(second, first)
        self.assertEqual(self.store.get_report(second).group_id, first)
        self.assertEqual(self.store.get_report(second).link, "officer_merged")

    def test_delete_duplicate_and_tracking(self):
        first, second = self.two_reports()
        self.service.confirm_candidate(second, first)
        self.clock += timedelta(minutes=2)
        third = self.submit("pothole road again third", phone="9800000002")["id"]
        # third is candidate of first, not merged yet -> can't delete
        with self.assertRaises(ServiceError):
            self.service.delete_report(third)
        # merge third manually into first
        self.service.merge_groups(third, first)
        self.service.delete_report(third)
        self.assertIsNone(self.store.get_report(third))
        tracked = self.service.track(third)
        self.assertEqual(tracked["id"], third)
        self.assertEqual(tracked["status"], "submitted")
        # first report cannot be deleted
        with self.assertRaises(ServiceError):
            self.service.delete_report(first)
        # deleted sender still counts for the group
        queue = self.service.queue()
        group = next(g for g in queue["groups"] if g["group_id"] == first)
        self.assertEqual(group["deleted_count"], 1)
        self.assertGreaterEqual(group["reporters"], 2)

    def test_same_reporter_counts_once(self):
        first, second = self.two_reports()
        self.service.confirm_candidate(second, first)
        queue = self.service.queue()
        group = next(g for g in queue["groups"] if g["group_id"] == first)
        self.assertEqual(group["reporters"], 1)
        self.assertEqual(group["multiplier"], 1.2426)
        self.assertEqual(group["report_count"], 2)


class AudioAndRetryTests(Base):
    def test_transcribe_stores_before_asr_and_survives_failure(self):
        def fail(data):
            raise RuntimeError("model loading")
        self.transcribe = fail
        result = self.service.transcribe_audio(b"RIFFxxxxWAVE", "audio/wav")
        self.assertTrue(result["pending_processing"])
        self.assertEqual(result["transcript"], "")
        self.assertRegex(result["audio_key"], r"^audio/[0-9a-f]{32}\.wav$")
        self.assertEqual(self.store.get_audio(result["audio_key"]), b"RIFFxxxxWAVE")

    def test_transcribe_empty_and_oversized(self):
        with self.assertRaises(ServiceError) as err:
            self.service.transcribe_audio(b"", "audio/webm")
        self.assertEqual(err.exception.status, 400)
        with patch.object(config, "MAX_AUDIO_BYTES", 4):
            with self.assertRaises(ServiceError) as err:
                self.service.transcribe_audio(b"12345", "audio/webm")
            self.assertEqual(err.exception.status, 413)

    def test_transcribe_unreadable_returns_422(self):
        def bad(data):
            raise ValueError("Not a readable recording")
        self.transcribe = bad
        with self.assertRaises(ServiceError) as err:
            self.service.transcribe_audio(b"junk", "audio/webm")
        self.assertEqual(err.exception.status, 422)

    def test_audio_only_submit_and_reprocess(self):
        self.transcribe = lambda data: (_ for _ in ()).throw(RuntimeError("offline"))
        result = self.service.transcribe_audio(b"audio bytes", "audio/webm")
        self.assertTrue(result["pending_processing"])
        key = result["audio_key"]
        submitted = self.submit("", pending_processing=True, audio_key=key)
        report_id = submitted["id"]
        report = self.store.get_report(report_id)
        self.assertEqual(report.processing_status, "pending_processing")
        self.assertEqual(report.transcript, "")
        self.assertEqual(report.audio_path, key)
        self.assertEqual(submitted["status"], "pending_processing")
        self.assertEqual(self.service.track(report_id)["status"], "pending_processing")
        # storage still has audio
        self.assertEqual(self.store.get_audio(key), b"audio bytes")
        # retry: ASR works now
        self.transcribe = lambda data: "pothole on the road"
        self.assertEqual(self.service.reprocess_pending(), 1)
        report = self.store.get_report(report_id)
        self.assertEqual(report.processing_status, "processed")
        self.assertEqual(report.transcript, "pothole on the road")
        self.assertEqual(report.category, "road")
        self.assertEqual(self.service.track(report_id)["status"], "submitted")
        # idempotent
        self.assertEqual(self.service.reprocess_pending(), 0)

    def test_reprocess_asr_still_down_stays_pending(self):
        self.transcribe = lambda data: (_ for _ in ()).throw(RuntimeError("offline"))
        key = self.service.transcribe_audio(b"bytes", "audio/webm")["audio_key"]
        submitted = self.submit("", pending_processing=True, audio_key=key)
        self.assertEqual(self.service.reprocess_pending(), 0)
        self.assertEqual(self.store.get_report(submitted["id"]).processing_status, "pending_processing")

    def test_reprocess_missing_audio_marks_failed(self):
        key = "audio/" + "a" * 32 + ".webm"
        self.store._audio.clear()
        submitted = self.submit("", pending_processing=True, audio_key=key)
        self.assertEqual(self.service.reprocess_pending(), 0)
        self.assertEqual(self.store.get_report(submitted["id"]).processing_status, "failed")

    def test_pending_reports_visible_in_queue(self):
        self.embedding = lambda text: (_ for _ in ()).throw(RuntimeError("offline"))
        submitted = self.submit("pothole near the school")
        queue = self.service.queue()
        member = next(m for g in queue["groups"] for m in g["members"] if m["id"] == submitted["id"])
        self.assertEqual(member["processing_status"], "pending_processing")
        self.assertEqual(member["status"], "pending_processing")

    def test_translate_pending(self):
        submitted = self.submit("पोखरा road")
        report = self.store.get_report(submitted["id"])
        self.assertEqual(report.text_en, "")
        self.assertTrue(self.service.translate_pending())
        self.assertEqual(self.store.get_report(submitted["id"]).text_en,
                         "translated: " + report.transcript)


class TrackingTimestampTests(Base):
    def test_public_updated_uses_status_history_not_row_updated_at(self):
        submitted = self.submit("pothole near the school")
        report_id = submitted["id"]
        group = report_id
        self.clock += timedelta(hours=1)
        self.service.set_status(group, "in_progress", "Team sent")
        tracked = self.service.track(report_id)
        status_time = tracked["history"][-1]["at"]
        self.assertEqual(tracked["updated_at"], status_time)
        # internal row edits / AI processing update complaints.updated_at only
        later = self.clock + timedelta(days=2)
        report = self.store.get_report(report_id)
        report.updated_at = later
        report.text_en = "A team is on the way"
        self.store.save_reports([report])
        again = self.service.track(report_id)
        self.assertEqual(again["updated_at"], status_time)

    def test_internal_processing_does_not_add_history(self):
        submitted = self.submit("pothole near the school")
        report = self.store.get_report(submitted["id"])
        self.assertEqual(len(report.history), 1)
        self.assertEqual(report.history[0]["status"], "submitted")
        self.clock += timedelta(hours=5)
        self.service.set_status(report.group_id, "resolved", "Fixed")
        report = self.store.get_report(submitted["id"])
        self.assertEqual([h["status"] for h in report.history], ["submitted", "resolved"])
        self.assertEqual(len(report.history), 2)
        self.assertEqual(self.service.track(submitted["id"])["updated_at"],
                         report.history[-1]["at"])

    def test_track_hides_private_fields(self):
        submitted = self.submit("pothole near the school", address="Secret lane 4")
        tracked = self.service.track(submitted["id"])
        for key in ("transcript", "original_transcript", "phone", "audio_path", "text_en"):
            self.assertNotIn(key, tracked)
        self.assertNotIn("Secret lane", str(tracked.get("history", [])))

    def test_track_unknown_404(self):
        with self.assertRaises(ServiceError) as err:
            self.service.track("JA-NOPE00")
        self.assertEqual(err.exception.status, 404)


class QueueAndStatsTests(Base):
    def test_priority_order_and_levels(self):
        # high: live wire severity 10
        self.submit("live wire on the street", lat=27.7172, lng=85.3240)
        # low: garbage severity 4
        self.submit("garbage pile", lat=27.7200, lng=85.3300)
        queue = self.service.queue()
        levels = [g["level"] for g in queue["groups"]]
        self.assertEqual(levels[0], "high")
        self.assertEqual([g["rank"] for g in queue["groups"]], list(range(1, len(levels) + 1)))
        self.assertEqual(queue["parameters"]["auto_threshold"], rules.MERGE["auto_threshold"])

    def test_status_filter_closed(self):
        submitted = self.submit()
        self.service.set_status(submitted["id"], "resolved", "Done")
        self.assertEqual(self.service.queue(closed=False)["groups"], [])
        closed = self.service.queue(closed=True)["groups"]
        self.assertEqual(len(closed), 1)
        self.assertEqual(closed[0]["status"], "resolved")
        self.assertEqual(closed[0]["members"][0]["status"], "resolved")

    def test_invalid_status(self):
        submitted = self.submit()
        with self.assertRaises(ServiceError) as err:
            self.service.set_status(submitted["id"], "pending_processing")
        self.assertEqual(err.exception.status, 422)

    def test_public_stats(self):
        old = self.submit("pothole old")
        recent = self.submit("garbage recent", lat=27.7200, lng=85.3300)
        self.clock += timedelta(days=8)
        new_one = self.submit("water leak", lat=27.7300, lng=85.3400)
        self.service.set_status(old["id"], "resolved")
        rejected = self.submit("theft", lat=27.7350, lng=85.3450)
        self.service.set_status(rejected["id"], "rejected")
        stats = self.service.public_stats()
        self.assertEqual(stats["completed"], 1)
        self.assertEqual(stats["delayed"], 1)
        self.assertEqual(stats["unaddressed"], 1)
        self.assertEqual(stats["total"], 3)
        self.assertIsNotNone(stats["updated_at"])

    def test_my_complaints_only_own(self):
        mine = self.submit("pothole mine", phone="9812345678")
        self.submit("pothole other", phone="9800000001", lat=27.7190, lng=85.3300)
        items = self.service.my_complaints("+9779812345678")
        self.assertEqual([i["id"] for i in items], [mine["id"]])


class KeywordTests(Base):
    def test_keyword_crud_rescores_open_reports(self):
        submitted = self.submit("strange new word here")
        report = self.store.get_report(submitted["id"])
        self.assertEqual(report.category, "other")
        self.assertTrue(report.needs_review)
        added = self.service.add_keyword("strange", "safety", 9)
        self.assertEqual(added["rescored"], 1)
        report = self.store.get_report(submitted["id"])
        self.assertEqual(report.category, "safety")
        self.assertEqual(report.severity, 9)
        self.assertFalse(report.needs_review)
        key = added["id"]
        updated = self.service.update_keyword(key, "strange", "water", 6)
        self.assertEqual(updated["rescored"], 1)
        self.assertEqual(self.store.get_report(submitted["id"]).category, "water")
        self.assertEqual(self.service.delete_keyword(key)["rescored"], 1)
        self.assertEqual(self.store.get_report(submitted["id"]).category, "other")

    def test_invalid_keywords(self):
        with self.assertRaises(ServiceError):
            self.service.add_keyword("", "road", 5)
        with self.assertRaises(ServiceError):
            self.service.add_keyword("x", "unknown", 5)
        with self.assertRaises(ServiceError):
            self.service.add_keyword("x", "road", 11)
        with self.assertRaises(ServiceError):
            self.service.update_keyword(99999, "x", "road", 5)
        with self.assertRaises(ServiceError):
            self.service.delete_keyword(99999)

    def test_closed_reports_not_rescored(self):
        submitted = self.submit("strange new word here")
        self.service.set_status(submitted["id"], "resolved")
        self.service.add_keyword("strange", "safety", 9)
        self.assertEqual(self.store.get_report(submitted["id"]).category, "other")


if __name__ == "__main__":
    unittest.main()
