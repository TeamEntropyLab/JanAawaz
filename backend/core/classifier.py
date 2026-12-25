"""Rule-based category and severity. Exact keywords, then autocorrect, then similar meaning.

effective_severity = clamp(base_severity + sum(modifier_bonuses), 1, 10)
"""
import re

from core import fuzzy, rules
from core.normalize import clean_text

CATEGORIES = rules.CATEGORIES
NO_MATCH_SEVERITY = rules.category("other")["base_severity"]
_DEVA = r"\u0900-\u0963\u0966-\u097F"  # Devanagari without the danda punctuation


def keyword_pattern(word: str) -> re.Pattern:
    word = clean_text(word).lower()
    escaped = re.escape(word)
    if word.isascii():
        return re.compile(rf"(?<![a-z]){escaped}(?:s|es|ing|ed|ko|ma|le|haru)?(?![a-z])")
    # Suffixes may follow, but the keyword must START a word: "तार" must not match "लगातार".
    return re.compile(rf"(?<![{_DEVA}]){escaped}")


def _semantic(words: list[str], keywords: list[dict], similar) -> list[dict]:
    """Last resort: the closest keyword in MEANING, using the embedding model."""
    phrases = [w for w in words if len(w) >= 3]
    phrases += [f"{a} {b}" for a, b in zip(words, words[1:])]
    found = similar(phrases[:80], [k["word"] for k in keywords])
    if not found:
        return []
    phrase, word, score = found
    if score < rules.FUZZY["semantic_threshold"]:
        return []
    k = next(k for k in keywords if k["word"] == word)
    # a guess may pick the category, but never raises severity above the category's base
    return [{**k, "severity": min(k["severity"], rules.category(k["category"])["base_severity"]),
             "via": "meaning", "original": phrase, "similarity": round(score, 4)}]


def _find_hits(text: str, keywords: list[dict], similar) -> list[dict]:
    words = fuzzy.tokens(text)
    exact, rest = [], []
    for k in keywords:
        (exact if keyword_pattern(k["word"]).search(text) else rest).append(k)
    hits = [{**k, "via": "exact"} for k in exact]
    # words already explained by an exact keyword are not autocorrected to something else
    used = {t for k in exact for t in fuzzy.tokens(k["word"])}
    for k in rest:
        original = fuzzy.find(words, k["word"])
        if original and not any(t in used or any(t.startswith(u) for u in used) for t in original.split()):
            hits.append({**k, "via": "spelling", "original": original})
    if not hits and similar and words:
        hits = _semantic(words, keywords, similar)
    return hits


def _modifiers(text: str) -> list[dict]:
    out = []
    for name, spec in rules.MODIFIERS.items():
        term = next((t for t in spec["terms"] if keyword_pattern(t).search(text)), None)
        if term:
            out.append({"name": name, "label": spec["label"], "bonus": spec["bonus"], "term": term})
    return out


def classify(text: str, keywords: list[dict], similar=None) -> dict:
    """keywords = [{"word", "category", "severity"}]; similar(phrases, words) -> (phrase, word, score).

    Winning category, compared in this order: has an urgent keyword, weight of matches
    (longer phrases count more, meaning guesses count half), highest severity,
    exact matches, file order.
    """
    text = clean_text(text).lower()
    keywords = [k for k in keywords if k["category"] in rules.CATEGORY_RULES]
    grouped: dict[str, list[dict]] = {}
    for hit in _find_hits(text, keywords, similar):
        grouped.setdefault(hit["category"], []).append(hit)
    modifiers = _modifiers(text)

    if not grouped:
        base = rules.category("other")["base_severity"]
        return {"category": "other", "base_severity": base, "matched": [], "modifiers": modifiers,
                "severity": _clamp(base + sum(m["bonus"] for m in modifiers)), "needs_review": True}

    def rank(name: str):
        hits = grouped[name]
        severity = max(h["severity"] for h in hits)
        weight = sum(len(h["word"].split()) * (0.5 if h["via"] == "meaning" else 1) for h in hits)
        exact = sum(h["via"] == "exact" for h in hits)
        return (severity >= rules.PRIORITY["urgent_severity"], weight, severity, exact, -CATEGORIES.index(name))

    best = max(grouped, key=rank)
    hits = sorted(grouped[best], key=lambda h: (-h["severity"], h["word"]))
    base = rules.category(best)["base_severity"]
    top = hits[0]
    adjustments = list(modifiers)
    if top["severity"] != base:
        adjustments.insert(0, {"name": "keyword", "label": "Keyword", "term": top["word"],
                               "bonus": top["severity"] - base})
    matched = [{key: h[key] for key in ("word", "severity", "via", "original", "similarity") if key in h}
               for h in hits]
    return {"category": best, "base_severity": base, "matched": matched, "modifiers": adjustments,
            "severity": _clamp(base + sum(m["bonus"] for m in adjustments)),
            "needs_review": all(h["via"] == "meaning" for h in hits)}


def _clamp(value: int) -> int:
    return max(1, min(10, value))
