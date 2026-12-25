"""Pure, deterministic merge and priority math. See FORMULAS.md.

Nothing here reads the clock or the database: callers pass everything in.
"""
import math
from dataclasses import dataclass
from datetime import datetime
from typing import Optional

from core import rules
from core.geo import haversine_m

CLOSED_STATUSES = ("resolved", "rejected")
_EPS = 1e-9  # a value exactly on a threshold must not fail through float rounding


def cosine(a: list[float], b: list[float]) -> float:
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    return sum(x * y for x, y in zip(a, b)) / norm if norm else 0.0


def _unit(v: list[float]) -> list[float]:
    norm = math.sqrt(sum(x * x for x in v))
    return [x / norm for x in v] if norm else list(v)


def keyword_set(matched: list[dict]) -> set[str]:
    return {rules.canonical(m["word"]) for m in matched}


def jaccard(a: set, b: set) -> float:
    return len(a & b) / len(a | b) if a | b else 0.0


def in_valley(lat: float, lng: float) -> bool:
    b = rules.SETTINGS["valley_bounds"]
    return b["min_lat"] <= lat <= b["max_lat"] and b["min_lng"] <= lng <= b["max_lng"]


@dataclass
class Cluster:
    group_id: str
    anchor_id: str
    category: str
    status: str
    first_at: datetime
    lat: float
    lng: float
    centroid_embedding: Optional[list[float]]
    keywords: set


def build_cluster(members: list) -> Cluster:
    """Derived from the members every time, so merge, unmerge and undo can never leave it stale."""
    members = sorted(members, key=lambda r: (r.created_at, r.id))
    anchor = members[0]
    weights = rules.MERGE["location_weights"]
    w = [weights.get(r.location_source, weights["map_pin"]) for r in members]
    vectors = [_unit(r.embedding) for r in members if r.embedding]
    centroid = None
    if vectors:
        centroid = _unit([sum(column) / len(vectors) for column in zip(*vectors)])
    return Cluster(
        group_id=anchor.group_id, anchor_id=anchor.id, category=anchor.category, status=anchor.status,
        first_at=anchor.created_at,
        lat=sum(r.lat * k for r, k in zip(members, w)) / sum(w),
        lng=sum(r.lng * k for r, k in zip(members, w)) / sum(w),
        centroid_embedding=centroid,
        keywords=set().union(*(keyword_set(r.matched) for r in members)),
    )


def merge_score(report, cluster: Cluster) -> Optional[dict]:
    """Score breakdown, or None when any hard gate fails."""
    rule = rules.category(report.category)
    if report.category != cluster.category or cluster.status in CLOSED_STATUSES:
        return None
    age_hours = (report.created_at - cluster.first_at).total_seconds() / 3600
    if age_hours > rule["merge_window_hours"] + _EPS:
        return None
    if not (in_valley(report.lat, report.lng) and in_valley(cluster.lat, cluster.lng)):
        return None
    distance = haversine_m(cluster.lat, cluster.lng, report.lat, report.lng)
    radius = rule["merge_radius_m"]
    if distance > radius + _EPS or not report.embedding or not cluster.centroid_embedding:
        return None
    similarity = cosine(report.embedding, cluster.centroid_embedding)
    proximity = max(0.0, 1 - distance / radius)
    overlap = jaccard(keyword_set(report.matched), cluster.keywords)
    weights = rules.MERGE["weights"]
    score = (weights["cosine"] * similarity + weights["proximity"] * proximity
             + weights["keywords"] * overlap)
    return {"cosine_sim": round(similarity, 4), "distance_m": round(distance, 1), "merge_radius_m": radius,
            "proximity": round(proximity, 4), "keyword_jaccard": round(overlap, 4),
            "weights": dict(weights), "merge_score": round(score, 4)}


def decide(score: float, category: str) -> str:
    """'merge', 'review' or 'new'."""
    if score >= rules.MERGE["auto_threshold"] - _EPS:
        return "merge" if rules.category(category).get("auto_merge", True) else "review"
    return "review" if score >= rules.MERGE["review_threshold"] - _EPS else "new"


def crowd_multiplier(report_count: int) -> float:
    return 1 + rules.PRIORITY["crowd_factor"] * math.log1p(max(0, report_count - 1))


def staleness_multiplier(hours_open: float) -> float:
    return 1 + min(max(0.0, hours_open) / rules.PRIORITY["staleness_hours"], rules.PRIORITY["staleness_cap"])


def scoring_breakdown(members: list, report_count: int, hours_open: float) -> dict:
    """The cluster takes its most severe report, so vague follow-ups never dilute it."""
    top = max(members, key=lambda r: (r.severity, -r.created_at.timestamp(), r.id))
    crowd = crowd_multiplier(report_count)
    stale = staleness_multiplier(hours_open)
    modifiers: dict[str, dict] = {}
    for r in members:
        for m in r.modifiers:
            if m["name"] != "keyword":
                modifiers.setdefault(m["name"], m)
    return {
        "base_severity": top.base_severity,
        "modifier_bonuses": [dict(m) for m in top.modifiers],
        "modifiers_triggered": sorted(modifiers),
        "matched_terms": sorted({m["word"] for r in members for m in r.matched}),
        "effective_severity": top.severity,
        "report_count": report_count,
        "crowd_multiplier": round(crowd, 4),
        "staleness_multiplier": round(stale, 4),
        "priority_score": round(top.severity * crowd * stale, 2),  # unrounded multipliers
    }


def level(severity: int) -> str:
    if severity >= rules.PRIORITY["urgent_severity"]:
        return "high"
    return "medium" if severity >= rules.PRIORITY["medium_severity"] else "low"


def sort_key(group: dict):
    """High, then medium, then low. Inside a level: priority, severity, size, waiting longest, id."""
    return ({"high": 0, "medium": 1, "low": 2}[group["level"]], -group["score"], -group["severity"],
            -group["report_count"], group["oldest_at"], group["group_id"])
