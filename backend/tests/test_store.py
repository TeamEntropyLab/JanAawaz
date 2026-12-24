"""Store tests: MemoryStore directly and SupabaseStore against a fake HTTP client."""
import unittest
from datetime import datetime, timezone

import config
from store import Report, SupabaseStore, StoreError, parse_time, to_report, to_row


class FakeResponse:
    def __init__(self, status=200, data=None):
        self.status_code = status
        self._data = data
        self.content = b"" if data is None else b"json"

    def json(self):
        return self._data


class FakeClient:
    def __init__(self, handler=None):
        self.handler = handler
        self.calls = []

    def request(self, method, url, params=None, json=None, headers=None):
        self.calls.append({"method": method, "url": url, "params": params, "json": json,
                           "headers": headers or {}})
        if self.handler:
            return self.handler(method, url, params, json, headers or {})
        return FakeResponse(200, [])

    def get(self, url, headers=None):
        self.calls.append({"method": "GET-RAW", "url": url, "headers": headers or {}})
        if self.handler:
            return self.handler("GET-RAW", url, None, None, headers or {})
        return FakeResponse(200, b"")

    def post(self, url, content=None, headers=None):
        self.calls.append({"method": "POST-RAW", "url": url, "content": content,
                           "headers": headers or {}})
        if self.handler:
            return self.handler("POST-RAW", url, None, content, headers or {})
        return FakeResponse(200, [])


def report(**overrides):
    now = datetime(2026, 12, 24, 10, 0, tzinfo=timezone.utc)
    data = dict(
        id="JA-ABC123", reporter_hash="citizen-1", transcript="pothole road",
        original_transcript="pothole road", lat=27.7172, lng=85.324, address="Lalitpur",
        municipality="Lalitpur", ward="5", embedding=[1.0, 0.0], category="road",
        severity=6, matched=[{"word": "pothole", "severity": 6}], needs_review=False,
        status="submitted", processing_status="processed", created_at=now, updated_at=now,
        group_id="JA-ABC123",
    )
    data.update(overrides)
    return Report(**data)


class ParseTests(unittest.TestCase):
    def test_parse_time_short_fraction(self):
        value = parse_time("2026-12-24T10:00:00.5Z")
        self.assertEqual(value.microsecond, 500000)
        self.assertEqual(value.tzinfo, timezone.utc)
        value = parse_time("2026-12-24T10:00:00+00:00")
        self.assertEqual(value.year, 2026)

    def test_to_report_uses_history_time_and_audio(self):
        row = {
            "tracking_id": "JA-ABC123", "citizen_id": "c1", "edited_transcript": "edited",
            "original_transcript": "original", "latitude": 27.7, "longitude": 85.3,
            "address": "", "municipality": "", "ward": 5, "embedding": [1.0],
            "category": "road", "severity": 6, "matched": [], "needs_review": False,
            "status": "in_progress", "processing_status": "processed",
            "created_at": "2026-12-24T10:00:00Z", "group_id": "JA-ABC123",
            "previous_group_id": None, "previous_link": "new", "declined_group": "",
            "link_type": "new", "text_en": "pothole", "audio_path": "audio/x.webm",
            "status_history": [
                {"status": "submitted", "public_note": "", "created_at": "2026-12-24T10:00:00Z"},
                {"status": "in_progress", "public_note": "Team sent",
                 "created_at": "2026-12-24T11:00:00Z"},
            ],
        }
        r = to_report(row)
        self.assertEqual(r.transcript, "edited")
        self.assertEqual(r.original_transcript, "original")
        self.assertEqual(r.audio_path, "audio/x.webm")
        self.assertEqual(r.updated_at, parse_time("2026-12-24T11:00:00Z"))
        self.assertEqual(r.history[-1]["note"], "Team sent")
        self.assertEqual(r.ward, "5")
        self.assertEqual(len(r.history), 2)

    def test_to_row_keeps_citizen_status_submitted(self):
        r = report(processing_status="pending_processing")
        self.assertEqual(to_row(r)["status"], "submitted")
        self.assertEqual(to_row(r)["processing_status"], "pending_processing")


class MemoryStoreTests(unittest.TestCase):
    def test_seed_keywords_and_audio(self):
        from store import MemoryStore
        store = MemoryStore()
        words = {k["word"] for k in store.list_keywords()}
        self.assertIn("pothole", words)
        self.assertEqual(store.store_audio("audio/x.webm", b"abc"), "audio/x.webm")
        self.assertEqual(store.get_audio("audio/x.webm"), b"abc")
        self.assertIsNone(store.get_audio("audio/missing.webm"))

    def test_candidates_are_never_auto_confirmed(self):
        from store import MemoryStore
        store = MemoryStore()
        store.save_candidates("JA-NEW001", [{"id": "JA-OLD001", "similarity": 0.9,
                                             "distance_m": 10.0, "citizen_choice": "same"}])
        rows = store.list_candidates("JA-NEW001")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["decision"], "pending")
        self.assertEqual(rows[0]["citizen_choice"], "same")
        # saving again updates, does not duplicate
        store.save_candidates("JA-NEW001", [{"id": "JA-OLD001", "similarity": 0.95,
                                             "distance_m": 9.0}])
        rows = store.list_candidates("JA-NEW001")
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["similarity"], 0.95)
        self.assertEqual(store.decide_candidate("JA-NEW001", "JA-OLD001", "confirmed"), True)
        store.reset_confirmed_candidates("JA-NEW001")
        self.assertEqual(store.list_candidates("JA-NEW001")[0]["decision"], "pending")

    def test_pending_and_untranslated_filters(self):
        from store import MemoryStore
        store = MemoryStore()
        pending = report(id="JA-PEND01", processing_status="pending_processing",
                         transcript="", embedding=None)
        processed = report(id="JA-PROC01", text_en="")
        translated = report(id="JA-TRAN01", text_en="hello")
        for item in (pending, processed, translated):
            store.add_report(item)
        self.assertEqual([r.id for r in store.pending_processing_reports()], ["JA-PEND01"])
        self.assertEqual([r.id for r in store.pending_embeddings()], ["JA-PEND01"])
        nxt = store.next_untranslated(set())
        self.assertEqual(nxt.id, "JA-PROC01")
        self.assertIsNone(store.next_untranslated({"JA-PROC01"}))

    def test_delete_moves_to_deleted_list(self):
        from store import MemoryStore
        store = MemoryStore()
        main = report(id="JA-MAIN01", group_id="JA-MAIN01")
        dup = report(id="JA-DUP001", group_id="JA-MAIN01", created_at=datetime(2026, 12, 24, 11, tzinfo=timezone.utc))
        store.add_report(main)
        store.add_report(dup)
        store.delete_report(dup, main)
        self.assertIsNone(store.get_report("JA-DUP001"))
        gone = store.get_deleted("JA-DUP001")
        self.assertEqual(gone.main_id, "JA-MAIN01")
        self.assertEqual(gone.reporter_hash, "citizen-1")


class SupabaseStoreTests(unittest.TestCase):
    def make_store(self, handler=None, key="sb_secret_test"):
        self.fake = FakeClient(handler)

        def default(method, url, params, body, headers):
            if "urgency_keywords" in url and method == "GET":
                return FakeResponse(200, [{"id": 1}])  # non-empty: no seeding
            return FakeResponse(200, [])
        self.fake.handler = handler or default
        return SupabaseStore("https://example.supabase.co", key, client=self.fake)

    def test_secret_key_not_sent_as_bearer(self):
        store = self.make_store()
        self.assertEqual(store._headers["apikey"], "sb_secret_test")
        self.assertNotIn("Authorization", store._headers)
        legacy = self.make_store(key="service-role-jwt")
        self.assertEqual(legacy._headers["Authorization"], "Bearer service-role-jwt")

    def test_seeds_when_empty(self):
        def handler(method, url, params, body, headers):
            if "urgency_keywords" in url and method == "GET":
                return FakeResponse(200, [])
            return FakeResponse(201, [])
        self.make_store(handler)
        posts = [c for c in self.fake.calls if c["method"] == "POST" and "urgency_keywords" in c["url"]]
        self.assertEqual(len(posts), 1)
        self.assertIsInstance(posts[0]["json"], list)
        self.assertIn("pothole", {row["word"] for row in posts[0]["json"]})

    def test_citizen_upsert(self):
        def handler(method, url, params, body, headers):
            if "citizens" in url:
                return FakeResponse(201, [{"id": "citizen-uuid"}])
            return FakeResponse(200, [{"id": 1}])
        store = self.make_store(handler)
        cid = store.citizen_id("+9779812345678", "fallback")
        self.assertEqual(cid, "citizen-uuid")
        call = next(c for c in self.fake.calls if "citizens" in c["url"])
        self.assertEqual(call["params"]["on_conflict"], "phone")
        self.assertEqual(call["json"], {"phone": "+9779812345678"})
        self.assertIn("resolution=merge-duplicates", call["headers"]["Prefer"])

    def test_add_report_and_pending_queries(self):
        store = self.make_store()
        store.add_report(report(processing_status="pending_processing"))
        add = next(c for c in self.fake.calls if c["method"] == "POST" and "complaints" in c["url"])
        self.assertEqual(add["json"]["processing_status"], "pending_processing")
        self.assertEqual(add["json"]["status"], "submitted")
        self.assertEqual(add["json"]["citizen_id"], "citizen-1")
        self.assertEqual(add["json"]["latitude"], 27.7172)
        self.assertEqual(add["json"]["ward"], 5)
        self.fake.calls.clear()
        store.pending_processing_reports()
        call = next(c for c in self.fake.calls if c["method"] == "GET")
        self.assertEqual(call["params"]["processing_status"], "neq.processed")
        self.assertNotIn("category", call["params"])

    def test_save_reports_uses_rpc_with_note(self):
        store = self.make_store()
        r = report(status="in_progress", note="Team sent")
        store.save_reports([r])
        call = next(c for c in self.fake.calls if "ja_save_reports" in c["url"])
        self.assertEqual(call["json"]["p_reports"][0]["note"], "Team sent")
        self.assertEqual(call["json"]["p_reports"][0]["processing_status"], "processed")
        self.assertEqual(r.note, "")

    def test_candidate_rpc_methods(self):
        def handler(method, url, params, body, headers):
            if "ja_decide_candidate" in url:
                return FakeResponse(200, True)
            if "urgency_keywords" in url:
                return FakeResponse(200, [{"id": 1}])
            return FakeResponse(200, [])
        store = self.make_store(handler)
        store.save_candidates("JA-NEW001", [{"id": "JA-OLD001", "similarity": 0.9,
                                             "distance_m": 12.0, "citizen_choice": "same"}])
        call = next(c for c in self.fake.calls if "ja_save_duplicate_candidates" in c["url"])
        self.assertEqual(call["json"]["p_complaint"], "JA-NEW001")
        self.assertEqual(call["json"]["p_candidates"][0]["similarity"], 0.9)
        self.assertEqual(call["json"]["p_candidates"][0]["citizen_choice"], "same")
        self.fake.calls.clear()
        store.list_candidates("JA-NEW001")
        call = self.fake.calls[-1]
        self.assertIn("ja_candidates", call["url"])
        self.assertEqual(call["json"], {"p_complaint": "JA-NEW001"})
        self.assertTrue(store.decide_candidate("JA-NEW001", "JA-OLD001", "confirmed"))
        call = self.fake.calls[-1]
        self.assertEqual(call["json"]["p_decision"], "confirmed")
        store.reset_confirmed_candidates("JA-OLD001")
        call = self.fake.calls[-1]
        self.assertIn("ja_reset_confirmed_candidates", call["url"])
        self.assertEqual(call["json"], {"p_report": "JA-OLD001"})

    def test_audio_storage_roundtrip_and_404(self):
        def handler(method, url, params, body, headers):
            if method == "GET-RAW":
                return FakeResponse(404, None)
            if "urgency_keywords" in url:
                return FakeResponse(200, [{"id": 1}])
            return FakeResponse(200, [])
        store = self.make_store(handler)
        key = "audio/" + "a" * 32 + ".webm"
        self.assertEqual(store.store_audio(key, b"abcdef", "audio/webm"), key)
        call = next(c for c in self.fake.calls if c["method"] == "POST-RAW")
        self.assertIn("/storage/v1/object/complaint-audio/" + key, call["url"])
        self.assertEqual(call["content"], b"abcdef")
        self.assertEqual(call["headers"]["x-upsert"], "true")
        self.assertIsNone(store.get_audio(key))

    def test_http_error_becomes_store_error(self):
        def handler(method, url, params, body, headers):
            if method == "GET" and "urgency_keywords" in url:
                return FakeResponse(200, [{"id": 1}])
            return FakeResponse(500, {"code": "XX000", "message": "boom"})
        store = self.make_store(handler)
        with self.assertRaises(StoreError) as err:
            store.add_keyword("x", "road", 5)
        self.assertIn("500", str(err.exception))

    def test_pagination(self):
        rows = [{"id": i, "word": f"w{i}", "category": "road", "severity": 5} for i in range(600)]

        def handler(method, url, params, body, headers):
            if "urgency_keywords" in url and method == "GET":
                if params.get("limit") == 1:
                    return FakeResponse(200, [{"id": 1}])
                offset = params.get("offset", 0)
                return FakeResponse(200, rows[offset:offset + params["limit"]])
            return FakeResponse(200, [])
        store = self.make_store(handler)
        self.assertEqual(len(store.list_keywords()), 600)


if __name__ == "__main__":
    unittest.main()
