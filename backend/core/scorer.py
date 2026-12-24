"""The deterministic math: similarity, candidate match rule, priority and ordering. See FORMULAS.md."""
import math

import config
from core.geo import haversine_m


def cosine(a: list[float], b: list[float]) -> float:
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    return sum(x * y for x, y in zip(a, b)) / norm if norm else 0.0


def compare(report, anchor) -> tuple[float, float | None]:
    """(distance in metres, cosine similarity or None) between a report and a group anchor."""
    distance = haversine_m(anchor.lat, anchor.lng, report.lat, report.lng)
    similarity = None
    if report.embedding and anchor.embedding:
        similarity = cosine(report.embedding, anchor.embedding)
    return distance, similarity


def match_candidate(report, anchor) -> tuple[float, float] | None:
    """(distance, similarity) when the candidate rules hold, otherwise None.

    A match only proposes a duplicate candidate. It never merges reports;
    an authorised officer must confirm every merge.
    """
    if report.category != anchor.category:
        return None
    distance, similarity = compare(report, anchor)
    if similarity is None or distance > config.CLUSTER_RADIUS_M:
        return None
    # the epsilon stops a value exactly on the threshold failing through float rounding
    if similarity < config.SIMILARITY_THRESHOLD - 1e-9:
        return None
    return distance, similarity


def crowd_multiplier(unique_reporters: int) -> float:
    extra = max(0, unique_reporters - 1)
    return round(min(config.CROWD_MULTIPLIER_CAP, 1 + config.CROWD_STEP * extra), 4)


def priority_score(severity: int, unique_reporters: int) -> float:
    return round(severity * crowd_multiplier(unique_reporters), 2)


def sort_key(group: dict):
    """High, then medium, then low. Inside a level: priority, severity, crowd size, waiting longest, id."""
    return ({"high": 0, "medium": 1, "low": 2}[group["level"]], -group["score"], -group["severity"], -group["reporters"],
            group["oldest_at"], group["group_id"])
