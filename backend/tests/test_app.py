"""HTTP tests through FastAPI TestClient (no real models, no network, in-memory store)."""
import unittest
import io
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi.testclient import TestClient

import config
import main
from core import rules
from service import Service
from store import MemoryStore
from PIL import Image

KEY = "test-api-key"


class AppTests(unittest.TestCase):
    def setUp(self):
        self.patches = [
            patch.object(config, "API_KEY", KEY),
            patch.object(config, "OTP_MODE", "mock"),
            patch.object(config, "OFFICER_PASSCODE", "officer-pass"),
            patch.object(config, "MAX_AUDIO_BYTES", 1024),
        ]
        # manual review flow: keep matches in the gray zone
        self.patches.append(patch.dict(rules.MERGE, {"auto_threshold": 1.01}))
        for p in self.patches:
            p.start()
        self.transcribe = lambda data: "pothole on road"
        self.embed = lambda text: [1.0, 0.0]
        self.clock = datetime(2026, 12, 24, 10, 0, tzinfo=timezone.utc)

        def tick():
            self.clock += timedelta(seconds=1)
            return self.clock

        main._service = Service(
            MemoryStore(), transcribe=lambda data: self.transcribe(data),
            embed=lambda text: self.embed(text), translate=lambda text: "translated",
            now=tick,
        )
        self.client = TestClient(main.app)
        self.headers = {"X-API-Key": KEY}

    def tearDown(self):
        main._service = None
        for p in reversed(self.patches):
            p.stop()

    def auth(self, phone="9812345678"):
        r = self.client.post("/auth/verify-otp", headers=self.headers,
                             json={"phone": phone, "code": "111111"})
        self.assertEqual(r.status_code, 200, r.text)
        return {"X-API-Key": KEY, "Authorization": f"Bearer {r.json()['token']}"}

    def officer(self):
        r = self.client.post("/officer/login", headers=self.headers, json={"passcode": "officer-pass"})
        self.assertEqual(r.status_code, 200, r.text)
        return {"X-API-Key": KEY, "Authorization": f"Bearer {r.json()['token']}"}

    def demo_officer(self, username):
        r = self.client.post("/officer/demo-login", headers=self.headers, json={"username": username})
        return r

    def submit(self, transcript="pothole near the school", **extra):
        body = {"transcript": transcript, "lat": 27.7172, "lng": 85.3240, "ward": "5",
                "municipality": "Kathmandu", **extra}
        r = self.client.post("/complaints", headers=self.auth(), json=body)
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_health_needs_no_key(self):
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["status"], "ok")
        self.assertEqual(r.json()["database"], "memory")

    def test_fail_closed_when_api_key_empty(self):
        with patch.object(config, "API_KEY", ""):
            r = self.client.get("/stats/public", headers=self.headers)
            self.assertEqual(r.status_code, 503)
            self.assertIn("not configured", r.json()["detail"])
            r = self.client.post("/auth/verify-otp", json={"phone": "9812345678", "code": "111111"})
            self.assertEqual(r.status_code, 503)
        self.assertEqual(self.client.get("/health").status_code, 200)

    def test_missing_or_wrong_key_rejected(self):
        self.assertEqual(self.client.get("/stats/public").status_code, 401)
        self.assertEqual(self.client.get("/stats/public", headers={"X-API-Key": "nope"}).status_code, 401)

    def test_otp_routes_and_validation(self):
        h = self.headers
        r = self.client.post("/auth/verify-otp", headers=h,
                             json={"phone": "+9779812345678", "code": "111111"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["phone"], "+9779812345678")
        r = self.client.post("/auth/verify-otp", headers=h, json={"phone": "9812345678", "code": "123456"})
        self.assertEqual(r.status_code, 400)
        r = self.client.post("/auth/verify-otp", headers=h, json={"phone": "123", "code": "111111"})
        self.assertEqual(r.status_code, 422)
        with patch.object(config, "OTP_MODE", ""):
            r = self.client.post("/auth/send-otp", headers=h, json={"phone": "9812345678"})
            self.assertEqual(r.status_code, 503)

    def test_demo_officer_login_is_trimmed_read_only_and_does_not_replace_real_login(self):
        for username in ("", " \t\n "):
            response = self.demo_officer(username)
            self.assertEqual(response.status_code, 422)

        for username, expected in (("suyog", "suyog"), ("anything123", "anything123"),
                                   ("not-in-the-database", "not-in-the-database")):
            response = self.demo_officer(username)
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["username"], expected)
            demo_headers = {
                **self.headers,
                "Authorization": f"Bearer {response.json()['token']}",
            }
            self.assertEqual(self.client.get("/officer/queue", headers=demo_headers).status_code, 200)
            self.assertEqual(self.client.get("/officer/categories", headers=demo_headers).status_code, 200)
            self.assertEqual(self.client.get("/officer/keywords", headers=demo_headers).status_code, 200)
            denied = self.client.post("/officer/groups/unknown/status", headers=demo_headers,
                                      json={"status": "resolved", "note": ""})
            self.assertEqual(denied.status_code, 401)

        trimmed = self.demo_officer("  demo user  ")
        self.assertEqual(trimmed.status_code, 200)
        self.assertEqual(trimmed.json()["username"], "demo user")
        self.assertEqual(self.client.post("/officer/login", headers=self.headers,
                                          json={"passcode": "officer-pass"}).status_code, 200)

    def test_citizen_routes_require_token(self):
        r = self.client.post("/complaints", headers=self.headers,
                             json={"transcript": "pothole", "lat": 27.7, "lng": 85.3})
        self.assertEqual(r.status_code, 401)
        r = self.client.get("/complaints/mine", headers=self.headers)
        self.assertEqual(r.status_code, 401)

    def test_submit_track_and_mine(self):
        posted = self.submit()
        self.assertTrue(posted["id"].startswith("JA-"))
        self.assertEqual(posted["status"], "submitted")
        track = self.client.get(f"/complaints/track/{posted['id']}", headers=self.headers)
        self.assertEqual(track.status_code, 200)
        data = track.json()
        self.assertEqual(data["id"], posted["id"])
        self.assertEqual(data["status"], "submitted")
        self.assertEqual(data["history"][0]["status"], "submitted")
        self.assertNotIn("transcript", data)
        mine = self.client.get("/complaints/mine", headers=self.auth())
        self.assertEqual(mine.status_code, 200)
        self.assertEqual([i["id"] for i in mine.json()["items"]], [posted["id"]])

    def test_photo_upload_validation_owner_and_public_privacy(self):
        h = self.auth()
        buffer = io.BytesIO()
        Image.new("RGB", (20, 20), "red").save(buffer, format="JPEG")
        jpeg = buffer.getvalue()

        unauthorized = self.client.post("/complaints/photos",
                                        headers={"X-API-Key": KEY},
                                        files={"file": ("photo.jpg", jpeg, "image/jpeg")})
        self.assertEqual(unauthorized.status_code, 401)

        uploaded = self.client.post("/complaints/photos", headers=h,
                                    files={"file": ("photo.jpg", jpeg, "image/jpeg")})
        self.assertEqual(uploaded.status_code, 200, uploaded.text)
        photo_id = uploaded.json()["id"]

        wrong = self.client.post("/complaints/photos", headers=h,
                                 files={"file": ("notes.txt", b"plain text", "text/plain")})
        self.assertEqual(wrong.status_code, 422)

        with patch.object(config, "MAX_PHOTO_BYTES", 10):
            too_large = self.client.post("/complaints/photos", headers=h,
                                         files={"file": ("photo.jpg", jpeg, "image/jpeg")})
            self.assertEqual(too_large.status_code, 413)

        posted = self.submit(photo_ids=[photo_id])
        queue = self.client.get("/officer/queue", headers=self.officer()).json()
        member = next(m for g in queue["groups"] for m in g["members"] if m["id"] == posted["id"])
        self.assertEqual(member["photo_count"], 1)
        self.assertEqual(member["photos"][0]["id"], photo_id)
        citizen_photo = self.client.get(f"/officer/photos/{photo_id}", headers=h)
        self.assertEqual(citizen_photo.status_code, 401)
        staff_photo = self.client.get(f"/officer/photos/{photo_id}", headers=self.officer())
        self.assertEqual(staff_photo.status_code, 200)

        track = self.client.get(f"/complaints/track/{posted['id']}", headers=self.headers).json()
        mine = self.client.get("/complaints/mine", headers=h).json()
        stats = self.client.get("/stats/public", headers=self.headers).json()
        for payload in (track, mine, stats):
            serialized = str(payload).lower()
            self.assertNotIn("storage_key", serialized)
            self.assertNotIn("photo_ids", serialized)
        for payload in (track, stats):
            self.assertNotIn("photo", str(payload).lower())

        # Owner can see metadata in /complaints/mine and stream bytes; other citizens cannot.
        self.assertEqual(mine["items"][0]["photo_count"], 1)
        self.assertEqual(mine["items"][0]["photos"][0]["id"], photo_id)
        owner_photo = self.client.get(f"/complaints/photos/{photo_id}", headers=h)
        self.assertEqual(owner_photo.status_code, 200)
        other_headers = self.auth("9841000099")
        other_photo = self.client.get(f"/complaints/photos/{photo_id}", headers=other_headers)
        self.assertEqual(other_photo.status_code, 403)
        anon_photo = self.client.get(f"/complaints/photos/{photo_id}", headers=self.headers)
        self.assertEqual(anon_photo.status_code, 401)

    def test_delete_duplicate_removes_its_photos(self):
        first = self.submit("pothole near the school")
        h = self.auth()
        buffer = io.BytesIO()
        Image.new("RGB", (16, 16), "green").save(buffer, format="JPEG")
        uploaded = self.client.post("/complaints/photos", headers=h,
                                    files={"file": ("photo.jpg", buffer.getvalue(), "image/jpeg")})
        photo_id = uploaded.json()["id"]
        second = self.submit("pothole near school again", photo_ids=[photo_id],
                             duplicate_choice="same", duplicate_of=first["id"])
        officer = self.officer()
        confirmed = self.client.post(
            f"/officer/candidates/{second['id']}/{first['id']}/confirm", headers=officer)
        self.assertEqual(confirmed.status_code, 200)
        deleted = self.client.delete(f"/officer/reports/{second['id']}", headers=officer)
        self.assertEqual(deleted.status_code, 200)
        self.assertIsNone(main._service.store.get_photo(photo_id))

    def test_photos_survive_confirm_unmerge_and_undo(self):
        first = self.submit("pothole near the school")
        h = self.auth()
        buffer = io.BytesIO()
        Image.new("RGB", (16, 16), "blue").save(buffer, format="PNG")
        uploaded = self.client.post("/complaints/photos", headers=h,
                                    files={"file": ("photo.png", buffer.getvalue(), "image/png")})
        photo_id = uploaded.json()["id"]
        second = self.submit("pothole near school again", photo_ids=[photo_id])

        officer = self.officer()
        confirmed = self.client.post(
            f"/officer/candidates/{second['id']}/{first['id']}/confirm", headers=officer)
        self.assertEqual(confirmed.status_code, 200)

        queue = self.client.get("/officer/queue", headers=officer).json()
        member = next(m for g in queue["groups"] for m in g["members"] if m["id"] == second["id"])
        self.assertEqual(member["photo_count"], 1)

        unmerged = self.client.post(f"/officer/reports/{second['id']}/unmerge", headers=officer)
        self.assertEqual(unmerged.status_code, 200)
        queue = self.client.get("/officer/queue", headers=officer).json()
        member = next(m for g in queue["groups"] for m in g["members"] if m["id"] == second["id"])
        self.assertEqual(member["photo_count"], 1)

        undone = self.client.post(f"/officer/reports/{second['id']}/undo", headers=officer)
        self.assertEqual(undone.status_code, 200)
        queue = self.client.get("/officer/queue", headers=officer).json()
        member = next(m for g in queue["groups"] for m in g["members"] if m["id"] == second["id"])
        self.assertEqual(member["photo_count"], 1)

    def test_bind_photos_runs_after_add_report_and_strips_png_metadata(self):
        from PIL import PngImagePlugin
        from photo_service import reencode_photo

        # Verify PNG text/metadata is stripped on re-encode.
        png_info = PngImagePlugin.PngInfo()
        png_info.add_text("GPS", "27.7172,85.3240")
        buf = io.BytesIO()
        Image.new("RGB", (20, 20), "purple").save(buf, format="PNG", pnginfo=png_info)
        cleaned, content_type, _key = reencode_photo(buf.getvalue(), config.MAX_PHOTO_BYTES)
        self.assertEqual(content_type, "image/png")
        with Image.open(io.BytesIO(cleaned)) as reloaded:
            self.assertNotIn("GPS", reloaded.info)

        # Verify add_report executes before bind_photos (required for Supabase FK lookup).
        h = self.auth()
        uploaded = self.client.post("/complaints/photos", headers=h,
                                    files={"file": ("meta.png", buf.getvalue(), "image/png")})
        self.assertEqual(uploaded.status_code, 200)
        photo_id = uploaded.json()["id"]

        order = []
        orig_add = main._service.store.add_report
        orig_bind = main._service.store.bind_photos

        def spy_add(report):
            order.append("add_report")
            return orig_add(report)

        def spy_bind(ids, citizen_id, complaint_id):
            order.append("bind_photos")
            return orig_bind(ids, citizen_id, complaint_id)

        with patch.object(main._service.store, "add_report", side_effect=spy_add), \
             patch.object(main._service.store, "bind_photos", side_effect=spy_bind):
            self.submit("broken pipe near temple", photo_ids=[photo_id])

        self.assertEqual(order, ["add_report", "bind_photos"])

    def test_transcribe_uploads_audio_and_returns_key(self):
        h = self.auth()
        r = self.client.post("/complaints/transcribe", headers={**h, "Content-Type": "audio/webm"},
                             content=b"RIFFxxxxWAVE")
        self.assertEqual(r.status_code, 200, r.text)
        data = r.json()
        self.assertEqual(data["transcript"], "pothole on road")
        self.assertFalse(data["pending_processing"])
        self.assertRegex(data["audio_key"], r"^audio/[0-9a-f]{32}\.webm$")
        self.assertEqual(main._service.store.get_audio(data["audio_key"]), b"RIFFxxxxWAVE")
        # empty / too large / unreadable
        self.assertEqual(self.client.post("/complaints/transcribe", headers=h, content=b"").status_code, 400)
        big = b"x" * (config.MAX_AUDIO_BYTES + 1)
        self.assertEqual(self.client.post("/complaints/transcribe", headers=h, content=big).status_code, 413)

        def bad(data):
            raise ValueError("Not a readable recording")
        self.transcribe = bad
        r = self.client.post("/complaints/transcribe", headers=h, content=b"junk")
        self.assertEqual(r.status_code, 422)

    def test_transcribe_asr_failure_returns_pending_key(self):
        def fail(data):
            raise RuntimeError("model offline")
        self.transcribe = fail
        r = self.client.post("/complaints/transcribe", headers=self.auth(), content=b"bytes")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["pending_processing"])
        self.assertEqual(r.json()["transcript"], "")
        self.assertTrue(r.json()["audio_key"].startswith("audio/"))

    def test_duplicate_candidates_endpoint_and_officer_confirm(self):
        first = self.submit()
        h = self.auth()
        r = self.client.post("/complaints/duplicates", headers=h,
                             json={"transcript": "pothole near school again",
                                   "lat": 27.7173, "lng": 85.3241})
        self.assertEqual(r.status_code, 200, r.text)
        cands = r.json()["candidates"]
        self.assertEqual(cands[0]["id"], first["id"])
        second = self.submit("pothole near school again", duplicate_choice="same",
                             duplicate_of=first["id"])
        queue = self.client.get("/officer/queue", headers=self.officer())
        self.assertEqual(queue.status_code, 200)
        groups = queue.json()["groups"]
        member = next(m for g in groups for m in g["members"] if m["id"] == second["id"])
        self.assertEqual(len(member["candidates"]), 1)
        self.assertEqual(member["candidates"][0]["id"], first["id"])
        self.assertEqual(member["candidates"][0]["citizen_choice"], "same")
        # citizen cannot confirm
        r = self.client.post(f"/officer/candidates/{second['id']}/{first['id']}/confirm", headers=h)
        self.assertEqual(r.status_code, 401)
        r = self.client.post(f"/officer/candidates/{second['id']}/{first['id']}/confirm",
                             headers=self.officer())
        self.assertEqual(r.status_code, 200, r.text)
        self.assertTrue(r.json()["confirmed"])
        # after merge both are in one issue
        queue = self.client.get("/officer/queue", headers=self.officer()).json()["groups"]
        group = next(g for g in queue if any(m["id"] == first["id"] for m in g["members"]))
        self.assertEqual({m["id"] for m in group["members"]}, {first["id"], second["id"]})
        # undo endpoint
        r = self.client.post(f"/officer/reports/{second['id']}/undo", headers=self.officer())
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["link"], "new")

    def test_officer_status_unmerge_delete_and_reprocess(self):
        first = self.submit()
        second = self.submit("pothole near school again")
        officer = self.officer()
        # manual merge + status
        r = self.client.post(f"/officer/groups/{second['id']}/merge", headers=officer,
                             json={"target_group_id": first["id"]})
        self.assertEqual(r.status_code, 200)
        r = self.client.post(f"/officer/groups/{first['id']}/status", headers=officer,
                             json={"status": "in_progress", "note": "Team sent"})
        self.assertEqual(r.status_code, 200)
        tracked = self.client.get(f"/complaints/track/{first['id']}", headers=self.headers).json()
        self.assertEqual(tracked["status"], "in_progress")
        self.assertEqual(tracked["history"][-1]["note"], "Team sent")
        # delete duplicate
        r = self.client.delete(f"/officer/reports/{second['id']}", headers=officer)
        self.assertEqual(r.status_code, 200, r.text)
        tracked = self.client.get(f"/complaints/track/{second['id']}", headers=self.headers)
        self.assertEqual(tracked.status_code, 200)
        # reprocess route
        r = self.client.post("/officer/reprocess", headers=officer)
        self.assertEqual(r.status_code, 200)
        self.assertIn("reprocessed", r.json())

    def test_keyword_routes(self):
        officer = self.officer()
        listed = self.client.get("/officer/keywords", headers=officer)
        self.assertEqual(listed.status_code, 200)
        self.assertTrue(any(k["word"] == "pothole" for k in listed.json()))
        r = self.client.post("/officer/keywords", headers=officer,
                             json={"word": "mystery", "category": "safety", "severity": 9})
        self.assertEqual(r.status_code, 200, r.text)
        key = r.json()["id"]
        r = self.client.put(f"/officer/keywords/{key}", headers=officer,
                            json={"word": "mystery", "category": "water", "severity": 5})
        self.assertEqual(r.status_code, 200)
        r = self.client.delete(f"/officer/keywords/{key}", headers=officer)
        self.assertEqual(r.status_code, 200)
        self.assertIn("rescored", r.json())

    def test_stats_and_not_found(self):
        self.submit()
        stats = self.client.get("/stats/public", headers=self.headers)
        self.assertEqual(stats.status_code, 200)
        self.assertEqual(stats.json()["total"], 1)
        r = self.client.get("/complaints/track/JA-NOPE00", headers=self.headers)
        self.assertEqual(r.status_code, 404)

    def test_expected_routes_exist(self):
        paths = set(main.app.openapi()["paths"])
        for path in ("/health", "/auth/send-otp", "/auth/verify-otp", "/complaints",
                     "/complaints/transcribe", "/complaints/duplicates", "/complaints/mine",
                     "/complaints/track/{report_id}", "/stats/public", "/officer/login",
                     "/officer/demo-login",
                     "/officer/queue", "/officer/reprocess",
                     "/officer/candidates/{complaint_id}/{candidate_id}/confirm",
                     "/officer/candidates/{complaint_id}/{candidate_id}/reject",
                     "/officer/keywords"):
            self.assertIn(path, paths)


if __name__ == "__main__":
    unittest.main()
