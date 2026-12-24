"""Run from ai-worker/:  python -m unittest discover tests     (needs no models or installs)"""
import math
import sys
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import config  # noqa: E402
from core import classifier, scorer  # noqa: E402
from core.geo import haversine_m, in_nepal  # noqa: E402
from service import Service, ServiceError  # noqa: E402
from store import MemoryStore  # noqa: E402

config.OTP_MODE = "mock"

KTM = (27.7172, 85.3240)


class Clock:
    def __init__(self):
        self.t = datetime(2026, 1, 1, tzinfo=timezone.utc)

    def __call__(self):
        self.t += timedelta(seconds=1)
        return self.t


def fake_embed(text):
    """Deterministic stand-in: texts sharing the first word are identical."""
    vector = [0.0] * 8
    vector[sum(map(ord, text.split()[0])) % 8] = 1.0
    return vector


class Base(unittest.TestCase):
    def setUp(self):
        self.clock = Clock()
        self.s = Service(MemoryStore(), fake_embed, self.clock)

    def send(self, text, who="a", lat=KTM[0], lng=KTM[1], **extra):
        return self.s.submit(who, {"transcript": text, "lat": lat, "lng": lng, **extra})

    def groups(self, **kw):
        return self.s.queue(**kw)["groups"]

    def group_of(self, report_id):
        return next(g for g in self.groups() if report_id in [m["id"] for m in g["members"]])


class Math(unittest.TestCase):
    def test_haversine_one_degree_of_latitude(self):
        self.assertAlmostEqual(haversine_m(27, 85, 28, 85), math.radians(1) * 6_371_000, places=3)

    def test_cosine(self):
        self.assertAlmostEqual(scorer.cosine([1, 0], [1, 1]), 1 / math.sqrt(2))
        self.assertEqual(scorer.cosine([0, 0], [1, 1]), 0)

    def test_multiplier_and_priority(self):
        self.assertEqual([scorer.crowd_multiplier(n) for n in (1, 2, 3, 8, 50)], [1, 1.15, 1.3, 2.0, 2.0])
        self.assertEqual(scorer.priority_score(7, 2), 8.05)

    def test_nepal_boundary(self):
        inside = [(27.7172, 85.324), (28.2096, 83.9856), (28.964, 80.182), (28.69, 80.59), (28.05, 81.62),
                  (27.50, 83.45), (27.01, 84.88), (26.73, 85.92), (26.45, 87.27), (26.54, 88.09),
                  (27.35, 87.67), (27.80, 86.71), (28.78, 83.72), (29.18, 83.96), (29.97, 81.82),
                  (29.85, 80.54), (28.28, 85.38), (27.97, 85.96), (26.54, 86.75), (29.27, 82.18)]
        outside = [(28.61, 77.21), (25.60, 85.10), (26.85, 80.95), (26.76, 83.37), (26.73, 88.40),
                   (27.33, 88.61), (29.65, 91.10), (29.27, 88.88), (27.57, 81.60), (0, 0)]
        self.assertEqual([p for p in inside if not in_nepal(*p)], [])
        self.assertEqual([p for p in outside if in_nepal(*p)], [])


class Keywords(Base):
    def classify(self, text):
        return classifier.classify(text, self.s.store.list_keywords())

    def test_devanagari_word_start(self):
        self.assertEqual(self.classify("लगातार समस्या छ")["category"], "other")
        self.assertEqual(self.classify("तार झुन्डिएको छ")["category"], "electricity")

    def test_urgent_category_beats_more_matches(self):
        self.assertEqual(self.classify("accident on road pothole khaldo")["category"], "safety")

    def test_edit_rescores_and_reorders(self):
        a, b = self.send("pothole here", "a")["id"], self.send("garbage here", "b")["id"]
        self.assertEqual(self.groups()[0]["members"][0]["id"], a)
        garbage = next(k for k in self.s.keywords() if k["word"] == "garbage")
        out = self.s.update_keyword(garbage["id"], "garbage", "sanitation", 9)
        self.assertEqual(out["rescored"], 1)
        top = self.groups()[0]
        self.assertEqual((top["members"][0]["id"], top["urgent"]), (b, True))

    def test_add_delete_and_validation(self):
        added = self.s.add_keyword("Sinkhole", "road", 10)["keyword"]
        self.assertEqual(self.classify("big sinkhole")["severity"], 10)
        for bad in (("sinkhole", "road", 5), ("x", "road", 5), ("abc", "nope", 5), ("abc", "road", 11)):
            with self.assertRaises(ServiceError):
                self.s.add_keyword(*bad)
        self.s.delete_keyword(added["id"])
        self.assertEqual(self.classify("big sinkhole")["category"], "other")


class Merging(Base):
    def test_merge_rule(self):
        first = self.send("pothole a", "a")["id"]
        near = self.send("pothole b", "b", lat=KTM[0] + 0.0017)["id"]   # about 189 m
        far = self.send("pothole c", "c", lat=KTM[0] + 0.0019)["id"]    # about 211 m
        words = self.send("broken road", "d")["id"]                     # different wording
        self.assertEqual(self.group_of(first)["group_id"], self.group_of(near)["group_id"])
        self.assertEqual(self.group_of(far)["report_count"], 1)
        self.assertEqual(self.group_of(words)["report_count"], 1)

    def test_same_person_counts_once(self):
        ids = [self.send("pothole", "a")["id"] for _ in range(3)]
        g = self.group_of(ids[0])
        self.assertEqual((g["report_count"], g["reporters"], g["score"]), (3, 1, 6))

    def test_citizen_choice(self):
        a = self.send("pothole", "a")["id"]
        b = self.send("pothole", "b", duplicate_choice="different", duplicate_of=a)["id"]
        self.assertNotEqual(self.group_of(a)["group_id"], self.group_of(b)["group_id"])
        far = self.send("pothole", "c", lat=28.2, lng=83.98, duplicate_choice="same", duplicate_of=a)["id"]
        self.assertEqual(self.group_of(far)["report_count"], 1)  # the rule is never bypassed

    def test_unmerge_anchor_keeps_the_rest_together(self):
        a, b, c = (self.send("pothole", w)["id"] for w in "abc")
        self.s.unmerge(a)
        self.assertEqual(self.group_of(a)["report_count"], 1)
        self.assertEqual({m["id"] for m in self.group_of(b)["members"]}, {b, c})
        self.s.undo(a)
        self.assertEqual(self.group_of(a)["report_count"], 3)
        with self.assertRaises(ServiceError):
            self.s.undo(a)

    def test_cannot_unmerge_single(self):
        with self.assertRaises(ServiceError):
            self.s.unmerge(self.send("pothole")["id"])

    def test_manual_merge_and_undo(self):
        a, b = self.send("pothole", "a")["id"], self.send("garbage", "b")["id"]
        ga, gb = self.group_of(a)["group_id"], self.group_of(b)["group_id"]
        self.s.merge(gb, ga)
        self.assertEqual(self.group_of(b)["report_count"], 2)
        self.s.undo(b)
        self.assertEqual(self.group_of(b)["group_id"], gb)


class Ordering(Base):
    def test_urgent_stays_above_a_bigger_crowd(self):
        for i in range(8):
            self.send("chori", f"p{i}")                    # 7 x 2.0 = 14, not urgent
        urgent = self.send("sparking", "z", lat=28.2, lng=83.98)["id"]  # 9 x 1.0 = 9
        first, second = self.groups()
        self.assertEqual((first["members"][0]["id"], first["score"], first["urgent"]), (urgent, 9, True))
        self.assertEqual((second["score"], second["urgent"], second["rank"]), (14, False, 2))

    def test_tie_goes_to_the_longest_waiting(self):
        a = self.send("pothole", "a")["id"]
        self.send("pothole", "b", lat=28.2, lng=83.98)
        self.assertEqual(self.groups()[0]["members"][0]["id"], a)


class Reports(Base):
    def test_mixed_nepali_report_is_understood(self):
        a = self.send("सिलामंगलको area नि र एउटा रोडमा जाम भएर पाइप फुटेउ यता")["id"]
        g = self.group_of(a)
        self.assertEqual((g["category"], g["severity"], g["level"]), ("water", 7, "medium"))

    def test_translation_fills_in_later(self):
        self.s._translate = lambda text: "There is a fire"
        a = self.send("डढेको छ")["id"]
        self.assertEqual(self.group_of(a)["members"][0]["text_en"], "")
        self.assertTrue(self.s.translate_pending())
        g = self.group_of(a)
        self.assertEqual((g["members"][0]["text_en"], g["level"]), ("There is a fire", "high"))
        self.assertFalse(self.s.translate_pending())

    def test_levels_order_before_score(self):
        for i in range(8):
            self.send("garbage", f"p{i}")                  # low, 4 x 2 = 8
        self.send("water", "z", lat=28.2, lng=83.98)       # medium, 5
        self.assertEqual([g["level"] for g in self.groups()], ["medium", "low"])


class Duplicates(Base):
    def test_delete_duplicate_keeps_id_and_supporter(self):
        a, b = self.send("pothole", "a")["id"], self.send("pothole", "b")["id"]
        with self.assertRaises(ServiceError):
            self.s.delete_duplicate(a)  # the first report stays
        self.s.delete_duplicate(b)
        g = self.group_of(a)
        self.assertEqual((g["report_count"], g["reporters"], g["deleted_count"]), (1, 2, 1))
        self.s.set_status(g["group_id"], "resolved", "Fixed")
        tracked = self.s.track(b)
        self.assertEqual((tracked["id"], tracked["status"], tracked["history"][-1]["note"]), (b, "resolved", "Fixed"))
        self.assertEqual([m["id"] for m in self.s.mine("b")], [b])
        with self.assertRaises(ServiceError):
            self.s.delete_duplicate(b)

    def test_cannot_delete_a_single_report(self):
        with self.assertRaises(ServiceError):
            self.s.delete_duplicate(self.send("pothole")["id"])

    def test_tracking_hides_the_transcript(self):
        self.assertNotIn("description", self.s.track(self.send("pothole")["id"]))

    def test_pending_report_is_retried_and_merged(self):
        a = self.send("pothole", "a")["id"]

        def broken(_):
            raise RuntimeError

        self.s._embed = broken
        b = self.send("pothole", "b")["id"]
        self.assertEqual(self.s.reprocess_pending(), 0)
        self.s._embed = fake_embed
        self.assertEqual(self.s.reprocess_pending(), 1)
        self.assertEqual(self.group_of(b)["group_id"], self.group_of(a)["group_id"])
        self.assertEqual(self.s.track(b)["status"], "submitted")


class Lifecycle(Base):
    def test_status_tracking_and_stats(self):
        a, b = self.send("pothole", "a")["id"], self.send("pothole", "b")["id"]
        self.s.set_status(self.group_of(a)["group_id"], "resolved", "Filled")
        self.assertEqual(self.s.track(b)["history"][-1]["note"], "Filled")
        self.assertEqual(self.groups(), [])
        self.assertEqual(len(self.groups(closed=True)), 1)
        new = self.send("pothole", "c")["id"]              # never joins a closed issue
        self.assertEqual(self.group_of(new)["report_count"], 1)
        stats = self.s.public_stats()
        self.assertEqual((stats["completed"], stats["unaddressed"], stats["total"]), (2, 1, 3))
        self.clock.t += timedelta(days=config.DELAY_DAYS + 1)
        self.assertEqual(self.s.public_stats()["delayed"], 1)

    def test_rejects_bad_input(self):
        for lat, lng, text in ((28.61, 77.21, "pothole"), (None, None, "pothole"), (*KTM, " ")):
            with self.assertRaises(ServiceError):
                self.send(text, lat=lat, lng=lng)

    def test_embedding_failure_keeps_complaint(self):
        def broken(_):
            raise RuntimeError
        self.s._embed = broken
        self.assertTrue(self.send("pothole")["processing_pending"])

    def test_roles(self):
        self.s.send_otp("+9779812345678")
        token = self.s.verify_otp("+9779812345678", config.DEMO_OTP)["token"]
        self.assertTrue(self.s.authorize(f"Bearer {token}", "citizen"))
        with self.assertRaises(ServiceError):
            self.s.authorize(f"Bearer {token}", "officer")
        officer = self.s.officer_login(self.s.passcode)["token"]
        self.assertEqual(self.s.authorize(f"Bearer {officer}", "officer"), "officer")


if __name__ == "__main__":
    unittest.main()
