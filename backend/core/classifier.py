"""Rule-based category and severity from the officer-editable keyword list. No LLM."""
import re

import config
from core.normalize import clean_text

CATEGORIES = ["safety", "electricity", "water", "road", "sanitation", "other"]
NO_MATCH_SEVERITY = 3
_DEVA = r"\u0900-\u0963\u0966-\u097F"  # Devanagari without the danda punctuation


def keyword_pattern(word: str) -> re.Pattern:
    word = clean_text(word).lower()
    escaped = re.escape(word)
    if word.isascii():
        return re.compile(rf"(?<![a-z]){escaped}(?:s|es|ing|ed|ko|ma|le|haru)?(?![a-z])")
    # Suffixes may follow, but the keyword must START a word: "तार" must not match "लगातार".
    return re.compile(rf"(?<![{_DEVA}]){escaped}")


def classify(text: str, keywords: list[dict]) -> dict:
    """keywords = [{"word", "category", "severity"}].

    Per category: severity = highest matched keyword severity.
    Winning category, compared in this order:
      urgent (severity >= URGENT_SEVERITY), number of matches, severity, CATEGORIES order.
    """
    text = clean_text(text).lower()
    hits: dict[str, list[tuple[str, int]]] = {}
    for k in keywords:
        if keyword_pattern(k["word"]).search(text):
            hits.setdefault(k["category"], []).append((k["word"], k["severity"]))

    if not hits:
        return {"category": "other", "severity": NO_MATCH_SEVERITY, "matched": [], "needs_review": True}

    def rank(category: str):
        severity = max(s for _, s in hits[category])
        return (severity >= config.URGENT_SEVERITY, len(hits[category]), severity,
                -CATEGORIES.index(category))

    best = max(hits, key=rank)
    matched = sorted(hits[best], key=lambda h: (-h[1], h[0]))
    return {"category": best, "severity": matched[0][1],
            "matched": [{"word": w, "severity": s} for w, s in matched], "needs_review": False}
