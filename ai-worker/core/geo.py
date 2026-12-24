"""Haversine distance and the Nepal boundary check."""
import math

EARTH_RADIUS_M = 6_371_000

# A COARSE hand-drawn outline of Nepal as (lat, lng), clockwise from the north-west.
# It is not a survey boundary. Points within BORDER_TOLERANCE_M of it are accepted
# so that real border towns are never rejected. For an exact border, replace this
# list with vertices from an official GeoJSON. Keep Frontend/src/lib/nepal.ts in step.
NEPAL_OUTLINE = [
    (30.20, 80.95), (30.45, 81.30), (30.10, 81.95), (29.95, 82.20), (29.60, 82.75),
    (29.33, 83.00), (29.20, 83.60), (29.30, 83.95), (28.95, 84.25), (28.60, 84.50),
    (28.70, 84.90), (28.30, 85.35), (28.35, 85.75), (27.95, 85.95), (28.15, 86.20),
    (28.00, 86.60), (27.99, 86.93), (27.83, 87.60), (27.90, 88.13),
    (27.45, 88.02), (27.00, 88.00), (26.62, 88.18),
    (26.37, 88.00), (26.45, 87.30), (26.35, 87.05), (26.55, 86.75), (26.60, 86.00),
    (26.65, 85.70), (26.85, 85.20), (27.00, 84.85), (27.35, 84.65), (27.45, 83.90),
    (27.47, 83.40), (27.35, 83.00), (27.50, 82.75), (27.70, 82.35), (27.95, 81.95),
    (28.00, 81.60), (28.30, 81.25), (28.45, 80.55), (28.67, 80.30), (28.95, 80.06),
    (29.20, 80.25), (29.45, 80.25), (29.80, 80.40), (29.95, 80.60),
]
BORDER_TOLERANCE_M = 8_000


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(min(1.0, a)))


def _segment_distance_m(lat, lng, a, b) -> float:
    """Distance to a segment on a local flat projection (fine at this scale)."""
    k = math.cos(math.radians(lat))
    ax, ay = (a[1] - lng) * k, a[0] - lat
    bx, by = (b[1] - lng) * k, b[0] - lat
    dx, dy = bx - ax, by - ay
    t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
    return math.hypot(ax + t * dx, ay + t * dy) * math.radians(1) * EARTH_RADIUS_M


def in_nepal(lat: float, lng: float) -> bool:
    inside = False
    edges = list(zip(NEPAL_OUTLINE, NEPAL_OUTLINE[1:] + NEPAL_OUTLINE[:1]))
    for (y1, x1), (y2, x2) in edges:  # ray casting
        if (y1 > lat) != (y2 > lat) and lng < x1 + (lat - y1) / (y2 - y1) * (x2 - x1):
            inside = not inside
    return inside or min(_segment_distance_m(lat, lng, a, b) for a, b in edges) <= BORDER_TOLERANCE_M
