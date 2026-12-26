"""Auto-merge, review flag, hard gates, urgency ranking and keyword autocorrect."""
import math
import unittest
from datetime import timedelta
from unittest.mock import patch

from core import classifier, rules, scorer
from store import seed_rows
from tests.classify_cases import CASES
from tests.test_service import Base

KEYWORDS = seed_rows()


def vec(similarity):
    """A unit vector with exactly this cosine similarity to [1, 0]."""
    return [similarity, math.sqrt(1 - similarity ** 2)]


class MergeFlowTests(Base):
    def setUp(self):
        super().setUp()
        self.embedding = lambda text: [1.0, 0.0]

    def pair(self, second="pothole again", similarity=1.0, first="pothole here", **kw):
        a = self.submit(first)["id"]
        self.clock += timedelta(minutes=5)
        self.embedding = lambda text: vec(similarity)
        b = self.submit(second, phone="9800000001", **kw)["id"]
        return self.store.get_report(a), self.store.get_report(b)

    def test_auto_merge_updates_cluster_and_audits(self):
        a, b = self.pair()
        self.assertEqual((b.group_id, b.link), (a.group_id, "auto"))
        [entry] = [e for e in self.store.list_audit_logs() if e["actor"] == "auto_merge"]
        self.assertEqual(entry["action"], "merge")
        self.assertGreaterEqual(entry["detail"]["merge_score"], 0.78)
        for key in ("cosine_sim", "distance_m", "keyword_jaccard", "weights"):
            self.assertIn(key, entry["detail"])
        [group] = self.service.queue()["groups"]
        self.assertEqual(group["report_count"], 2)
        member = next(m for m in group["members"] if m["id"] == b.id)
        self.assertEqual((member["status"], member["merged"]), ("merged", True))
        self.assertEqual(self.service.track(b.id)["status"], "merged")
        self.assertEqual(b.scoring_breakdown["report_count"], 2)

    def test_undo_and_unmerge_work_on_auto_merge(self):
        a, b = self.pair()
        self.service.undo(b.id)
        self.assertEqual((b.group_id, b.link), (b.id, "new"))
        self.assertEqual(a.scoring_breakdown["report_count"], 1)
        self.service.merge_groups(b.group_id, a.group_id)
        self.service.unmerge(b.id)
        self.assertNotEqual(b.group_id, a.group_id)

    def test_unmerging_the_first_report_really_separates_it(self):
        a, b = self.pair()
        self.service.unmerge(a.id)
        self.assertNotEqual(a.group_id, b.group_id)

    def test_gray_zone_is_flagged_not_merged(self):
        # 0.55*0.3 + 0.30*1 + 0.15*1 = 0.615
        a, b = self.pair(similarity=0.3)
        self.assertEqual(b.group_id, b.id)
        self.assertEqual(b.possible_duplicate_of, a.group_id)
        self.assertAlmostEqual(b.duplicate_score, 0.615, places=3)
        self.service.reject_candidate(b.id, a.id)
        self.assertIsNone(b.possible_duplicate_of)

    def test_low_score_is_a_new_cluster(self):
        _, b = self.pair(similarity=0.0, second="road problem")
        self.assertIsNone(b.possible_duplicate_of)
        self.assertEqual(self.store.list_candidates(b.id), [])

    def test_different_category_same_spot_never_merges(self):
        a, b = self.pair(first="pothole here", second="garbage here")
        self.assertNotEqual(a.group_id, b.group_id)
        self.assertEqual(self.store.list_candidates(b.id), [])

    def test_closed_cluster_never_merges(self):
        a = self.submit("pothole here")["id"]
        self.service.set_status(a, "resolved")
        b = self.store.get_report(self.submit("pothole again")["id"])
        self.assertEqual(b.group_id, b.id)
        self.assertIsNone(b.possible_duplicate_of)

    def test_expired_window_never_merges(self):
        a = self.submit("pothole here")["id"]
        self.clock += timedelta(hours=rules.category("road")["merge_window_hours"] + 1)
        b = self.store.get_report(self.submit("pothole again")["id"])
        self.assertNotEqual(b.group_id, a)

    def test_outside_radius_or_valley_never_merges(self):
        a, b = self.pair(lat=27.7182)  # about 111 m, road radius is 80 m
        self.assertNotEqual(a.group_id, b.group_id)
        pokhara = dict(lat=28.2096, lng=83.9856)
        c = self.store.get_report(self.submit("pothole x", **pokhara)["id"])
        d = self.store.get_report(self.submit("pothole y", **pokhara)["id"])
        self.assertNotEqual(c.group_id, d.group_id)

    def test_sensitive_category_is_never_auto_merged(self):
        a, b = self.pair(first="domestic violence next door", second="domestic violence again")
        self.assertEqual(b.possible_duplicate_of, a.group_id)
        self.assertEqual(self.service.duplicates("domestic violence", 27.7172, 85.3240), [])

    def test_citizen_saying_different_blocks_auto_merge(self):
        a = self.submit("pothole here")["id"]
        b = self.submit("pothole again", duplicate_choice="different", duplicate_of=a)["id"]
        self.assertEqual(self.store.get_report(b).possible_duplicate_of, a)

    def test_critical_report_is_not_diluted(self):
        a, b = self.pair(first="live wire near the pole", second="pole problem")
        [group] = self.service.queue()["groups"]
        self.assertEqual(group["severity"], 10)
        self.assertIn("live wire", group["scoring_breakdown"]["matched_terms"])

    def test_gps_weighs_more_in_the_centroid(self):
        self.submit("pothole", location_source="gps")
        self.submit("pothole", lat=27.7175, location_source="map_pin")
        [group] = self.service.queue()["groups"]
        self.assertAlmostEqual(group["centroid"]["lat"], 27.7173, places=4)

    def test_one_critical_hazard_outranks_five_minor_reports(self):
        for n in range(5):
            self.submit("garbage pile", phone=f"980000000{n}")
        self.submit("live wire fallen", lat=27.7300, lng=85.3400)
        top, rest = self.service.queue()["groups"]
        self.assertEqual(top["category"], "electricity")
        self.assertEqual(rest["report_count"], 5)
        self.assertGreater(top["score"], rest["score"])


class MathTests(unittest.TestCase):
    def test_thresholds_are_inclusive(self):
        auto, review = rules.MERGE["auto_threshold"], rules.MERGE["review_threshold"]
        for score, expected in [(auto, "merge"), (auto - 0.0001, "review"), (review, "review"), (review - 0.0001, "new")]:
            self.assertEqual(scorer.decide(score, "road"), expected)

    def test_multipliers(self):
        self.assertEqual(scorer.crowd_multiplier(1), 1)
        self.assertAlmostEqual(scorer.crowd_multiplier(2), 1 + 0.35 * math.log(2))
        self.assertEqual(scorer.staleness_multiplier(0), 1)
        self.assertEqual(scorer.staleness_multiplier(500), 1.25)

    def test_severity_is_base_plus_bonuses_clamped(self):
        info = classifier.classify("pothole near the school, a child is injured", KEYWORDS)
        total = info["base_severity"] + sum(m["bonus"] for m in info["modifiers"])
        self.assertEqual(info["severity"], min(10, total))
        self.assertEqual(info["severity"], 9)  # 4 + pothole 2 + injury 2 + vulnerable 1


class AutocorrectTests(unittest.TestCase):
    def check(self, text, category, word):
        info = classifier.classify(text, KEYWORDS)
        self.assertEqual(info["category"], category, info)
        self.assertIn(word, [m["word"] for m in info["matched"]])

    def test_typos_and_spelling_variants(self):
        self.check("big pothol on the way", "road", "pothole")
        self.check("transfomer is making noise", "electricity", "transformer")
        self.check("garbge everywhere", "sanitation", "garbage")
        self.check("elecricity gone", "electricity", "electricity")
        self.check("bijulee chaina", "electricity", "bijuli")
        self.check("सडक मा खाल्डा", "road", "सडक")
        self.check("पानि आएन", "water", "पानी")

    def test_ordinary_words_are_not_corrected(self):
        for text in ("a small pile of waiter", "see you later there", "the light was right"):
            self.assertEqual(classifier.classify(text, KEYWORDS)["matched"], [], text)

    def test_labelled_reports(self):
        for expected, text in CASES:
            with self.subTest(text=text):
                self.assertEqual(classifier.classify(text, KEYWORDS)["category"], expected)

    def test_translation_is_read_too(self):
        info = classifier.classify("घरमा ठूलो आवाज आयो", KEYWORDS, "There was an explosion at home")
        self.assertEqual(info["category"], "fire")


if __name__ == "__main__":
    unittest.main()
