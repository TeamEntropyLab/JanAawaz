# Formulas

Values in brackets are defaults; change them in `backend/.env`. The officer console's
Formulas tab shows the live values.

## 1. Distance between two pins (haversine)

    a = sin²(Δφ/2) + cos φ1 · cos φ2 · sin²(Δλ/2)
    d = 2 · R · asin(√min(1, a)),   R = 6 371 000 m

φ is latitude and λ longitude, both in radians.

## 2. Text similarity (cosine, on 384-number MiniLM embeddings)

    s = (A · B) / (‖A‖ · ‖B‖)          s = 0 if either vector is all zeros

## 3. Candidate discovery rule

A new report R is proposed as a **duplicate candidate** of an open issue, compared with that
issue's anchor K (its oldest report), when all hold:

    category(R) = category(K)
    d(R, K) ≤ CLUSTER_RADIUS_M              [200 m]
    s(R, K) ≥ SIMILARITY_THRESHOLD          [0.72]

If several issues qualify: highest s, then smallest d, then issue id.

**A match only creates a candidate.** It never merges reports. The candidate row stores
`similarity_score`, `distance_m` and the citizen's same/different answer. Only an authorized
officer can confirm a merge; the officer can reject a candidate, and a confirmed merge can be
undone. Comparing with the anchor only stops a chain of reports stretching one issue across a
city. Reports are always submitted in their own group with their own tracking ID.

## 4. Report category and severity

For each category c with at least one matched keyword:

    sev(c) = highest severity of its matched keywords

The winning category is the largest of the tuple

    ( sev(c) ≥ URGENT_SEVERITY, number of matches, sev(c), fixed order )

fixed order: safety, electricity, water, road, sanitation, other.

No match: category "other", severity 3, flagged for review.

## 5. Issue priority

    S = max severity of the reports in the issue
    n = number of different people (one person reporting 5 times counts once)
    m = min(CROWD_MULTIPLIER_CAP, 1 + CROWD_STEP · (n − 1))      [min(2.0, 1 + 0.15(n − 1))]
    P = S · m                                                     (maximum 10 × 2 = 20)

m is rounded to 4 decimals and P to 2.

The issue starts as a single report. Its group grows only when an officer confirms a duplicate
candidate merge. A repeat from the same phone number counts as a follow-up (same person, not a
second supporter); a different phone number adds one supporter once merged.

## 6. Queue order

    urgency level: high if S ≥ URGENT_SEVERITY [8], medium if S ≥ 5, otherwise low

Sort by: high, then medium, then low; inside a level P high to low, S high to low, n high to
low, oldest anchor, issue id.

This is why a live wire (9 × 1.0 = 9) sits above a theft reported by 8 people (7 × 2.0 = 14).

## 7. Map centre of an issue

    centre = (mean of latitudes, mean of longitudes)     (accurate enough within a few hundred metres)

## 8. Inside Nepal

Ray-casting point-in-polygon on a coarse outline, or within 8 km of its edge.

## 9. Public figures

    completed   = reports with status resolved
    delayed     = open reports older than DELAY_DAYS     [7]
    unaddressed = open reports DELAY_DAYS old or newer (includes ones being worked on)
    total       = completed + delayed + unaddressed       (rejected are excluded)

## 10. Public tracking time

Public "last updated" time is the latest `status_history.created_at`. Internal row updates
(translation, keyword rescoring, embeddings, AI processing, `complaints.updated_at`) don't
change it.

## 11. Deleted duplicates

An officer may delete any report in an officially merged issue except the first. Its sender
still counts in n (section 5), and its Research ID shows the first report's progress.
