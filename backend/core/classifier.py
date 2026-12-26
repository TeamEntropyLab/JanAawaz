"""Rule-based category and severity: exact keywords, then spelling autocorrect.

Meaning across languages comes from also reading the English translation, never from
guessing that one word "is like" another.

effective_severity = clamp(base_severity + sum(modifier_bonuses), 1, 10)
"""
import re

from core import fuzzy, rules
from core.normalize import clean_text

CATEGORIES = rules.CATEGORIES
NO_MATCH_SEVERITY = rules.category("other")["base_severity"]
_DEVA = r"\u0900-\u0963\u0966-\u097F"  # Devanagari without the danda punctuation


# Endings that may follow a Nepali word without turning it into another word.
_DEVA_SUFFIX = "(?:को|का|की|मा|ले|लाई|हरू|हरु|बाट|सम्म|देखि|पनि|नै|सँग|भित्र|बाहिर|माथि|मुनि|तिर|चाहिँ|ै)*"


def keyword_pattern(word: str) -> re.Pattern:
    word = clean_text(word).lower()
    escaped = re.escape(word)
    if word.isascii():
        # "pul" must not match "pulling": very short words take no English verb endings
        endings = "s|es|ko|ma|le|haru" + ("|ing|ed" if len(word) > 3 else "")
        return re.compile(rf"(?<![a-z])({escaped})(?:{endings})?(?![a-z])")
    # The word may only continue with a grammatical ending: "पुल" is not "पुलिस".
    return re.compile(rf"(?<![{_DEVA}])({escaped}){_DEVA_SUFFIX}(?![{_DEVA}])")


def _exact(text: str, keywords: list[dict]) -> list[dict]:
    found = []
    for k in keywords:
        spans = [m.span() for m in keyword_pattern(k["word"]).finditer(text)]
        if spans:
            found.append((k, spans))

    def covered(word: str, span) -> bool:
        # "blast" inside "airplane blast" belongs to the longer phrase
        return any(other["word"] != word and len(other["word"]) > len(word)
                   and any(a <= span[0] and span[1] <= b for a, b in spans)
                   for other, spans in found)

    return [{**k, "via": "exact"} for k, spans in found
            if not all(covered(k["word"], span) for span in spans)]


def _find_hits(text: str, keywords: list[dict]) -> list[dict]:
    words = fuzzy.tokens(text)
    hits = _exact(text, keywords)
    matched = {h["word"] for h in hits}
    # words already explained by an exact keyword are not autocorrected to something else
    used = {t for h in hits for t in fuzzy.tokens(h["word"])}
    for k in keywords:
        if k["word"] in matched or keyword_pattern(k["word"]).search(text):
            continue
        original = fuzzy.find(words, k["word"])
        if original and not any(t.startswith(u) for t in original.split() for u in used):
            hits.append({**k, "via": "spelling", "original": original})
    return hits


def _modifiers(text: str) -> list[dict]:
    out = []
    for name, spec in rules.MODIFIERS.items():
        term = next((t for t in spec["terms"] if keyword_pattern(t).search(text)), None)
        if term:
            out.append({"name": name, "label": spec["label"], "bonus": spec["bonus"], "term": term})
    return out


def classify(text: str, keywords: list[dict], english: str = "") -> dict:
    """keywords = [{"word", "category", "severity"}]; english = translation, if there is one.

    Winning category, compared in this order: has an urgent keyword, weight of matches
    (longer phrases count more), highest severity, exact matches, file order.
    """
    text = clean_text(text).lower()
    keywords = [k for k in keywords if k["category"] in rules.CATEGORY_RULES]
    grouped: dict[str, list[dict]] = {}
    english = clean_text(english).lower()
    found: dict[str, dict] = {}
    # each text is read on its own, so phrases never span the two languages
    for part in (text, english if english != text else ""):
        for hit in _find_hits(part, keywords):
            if hit["word"] not in found or hit["via"] == "exact":
                found[hit["word"]] = hit
    for hit in found.values():
        grouped.setdefault(hit["category"], []).append(hit)
    modifiers = _modifiers(f"{text} . {english}")

    if not grouped:
        base = rules.category("other")["base_severity"]
        return {"category": "other", "base_severity": base, "matched": [], "modifiers": modifiers,
                "severity": _clamp(base + sum(m["bonus"] for m in modifiers)), "needs_review": True}

    def rank(name: str):
        hits = grouped[name]
        severity = max(h["severity"] for h in hits)
        weight = sum(len(h["word"].split()) for h in hits)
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
    matched = [{key: h[key] for key in ("word", "severity", "via", "original") if key in h}
               for h in hits]
    return {"category": best, "base_severity": base, "matched": matched, "modifiers": adjustments,
            "severity": _clamp(base + sum(m["bonus"] for m in adjustments)),
            "needs_review": False}


def _clamp(value: int) -> int:
    return max(1, min(10, value))
