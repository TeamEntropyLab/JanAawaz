# Formulas

Every tunable value is in `backend/data/categories.json` (restart the backend after editing).
The officer console's Formulas tab shows the live values. Officers edit keywords in the console.

## 1. Category and severity

Keywords are matched against the transcript and, separately, its English translation:

1. **Exact**, allowing grammatical endings only. A word inside a longer matched phrase is
   dropped ("blast" inside "airplane blast").
2. **Spelling autocorrect:** vowel-length and doubled-letter folding, then 1 edit (2 for words of
   9+ letters), same first letter, words of 5+ letters. `fuzzy.never_correct` blocks real words.

There is no guessing from word similarity. A report translated after processing is classified
again, unless it is closed or already merged.

Winning category: has an urgent keyword, then weight of matches (words per phrase), then severity, exact matches, file order. No match: `other`.

    effective_severity = clamp(base_severity + sum(modifier_bonuses), 1, 10)

Bonuses are `strongest keyword severity - category base` (may be negative) plus context
modifiers (injury, vulnerable people, immediate danger, long running).

## 2. Hard gates (all must pass)

Same category; cluster not resolved/rejected; report within `merge_window_hours` of the cluster's
first report; both points inside the Kathmandu Valley (27.57-27.82 N, 85.20-85.53 E); haversine
distance <= `merge_radius_m`; both embeddings exist. Outside the valley nothing is merged or flagged.

## 3. Merge score

    merge_score = 0.55*cosine_sim + 0.30*(1 - distance_m/merge_radius_m) + 0.15*keyword_jaccard

The cluster is represented by the normalised mean embedding and the weighted mean position
(GPS 2.0, map pin 1.0) of its reports, derived from the members each time, so unmerge and undo
stay correct. Jaccard compares keywords after mapping synonyms (pothole = khaldo).

| Score | Action |
| --- | --- |
| >= 0.65 | Merge into the best cluster; audit entry with actor `auto_merge` |
| 0.52 to < 0.65 | Keep separate, set `possible_duplicate_of`; officer merges or dismisses |
| < 0.52 | New cluster |

Exceptions that are flagged instead of merged: categories with `auto_merge: false`
(harassment, corruption, other), and a citizen who answered "different".

## 4. Priority

    crowd_multiplier     = 1 + 0.35*ln(report_count)          (log1p(report_count - 1))
    staleness_multiplier = 1 + min(hours_open/72, 0.25)       (caps at 18 hours)
    priority_score       = round(effective_severity * crowd * staleness, 2)

A cluster takes the highest severity of its reports. `report_count` includes deleted duplicates.
Set `priority.crowd_counts` to `"people"` to count each phone once.

Queue order: high (severity >= 8), then medium (>= 5), then low; inside a level by priority,
severity, report count, oldest. So volume never lifts a minor issue above an acute hazard.

`scoring_breakdown` is returned by `/officer/queue` and saved on each report when its cluster
changes (the live queue value also reflects waiting time).

## 5. Other

Inside Nepal: coarse outline with 8 km tolerance. Public `delayed`: open longer than `DELAY_DAYS`.
Public "last updated": latest `status_history.created_at`.
