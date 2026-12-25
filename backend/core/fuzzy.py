"""Autocorrect for keyword matching: typos and Nepali spelling variants.

Deterministic, no models. A token matches a keyword token when, after spelling
folding, they are equal or within a small edit distance.
"""
import re

from core import rules

_TOKEN = re.compile(r"[a-z]+|[\u0900-\u0963\u0971-\u097F]+")
# Long/short vowels, chandrabindu/anusvara and nukta are spelled interchangeably.
_DEVA_FOLD = str.maketrans({"ी": "ि", "ू": "ु", "ई": "इ", "ऊ": "उ", "ँ": "ं", "़": None, "व": "ब", "श": "स", "ष": "स"})
_ROMAN_FOLD = (("aa", "a"), ("ee", "i"), ("oo", "u"), ("ph", "f"), ("w", "v"))


def tokens(text: str) -> list[str]:
    return _TOKEN.findall(text.lower())


def fold(token: str) -> str:
    if not token.isascii():
        return token.translate(_DEVA_FOLD)
    for old, new in _ROMAN_FOLD:
        token = token.replace(old, new)
    return re.sub(r"(.)\1+", r"\1", token)


def edit_distance(a: str, b: str) -> int:
    """Levenshtein distance where swapping two neighbouring letters costs 1."""
    previous2, previous = None, list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        current = [i]
        for j, y in enumerate(b, 1):
            cost = min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (x != y))
            if i > 1 and j > 1 and x == b[j - 2] and a[i - 2] == y:
                cost = min(cost, previous2[j - 2] + 1)
            current.append(cost)
        previous2, previous = previous, current
    return previous[-1]


def _token_cost(word: str, key: str) -> int | None:
    """Edits needed to read `word` as `key`, or None when they are different words."""
    if word == key:
        return 0
    if word in rules.FUZZY["never_correct"]:
        return None
    a, b = fold(word), fold(key)
    # short words are too easy to confuse ("pipe"/"pile"); typos rarely change the first letter
    if len(b) < rules.FUZZY["min_length"] or not a or a[0] != b[0]:
        return 0 if a == b and len(key) >= 4 else None
    allowed = 2 if len(b) >= rules.FUZZY["two_edit_length"] else 1
    if abs(len(a) - len(b)) > allowed:
        return None
    distance = edit_distance(a, b)
    return distance if distance <= allowed else None


def find(words: list[str], keyword: str) -> str | None:
    """The stretch of the report that looks like a misspelling of `keyword`, or None."""
    if not rules.FUZZY["enabled"]:
        return None
    key = tokens(keyword)
    size = len(key)
    if not size:
        return None
    best = None
    for start in range(len(words) - size + 1):
        window = words[start:start + size]
        costs = [_token_cost(w, k) for w, k in zip(window, key)]
        if None not in costs and (best is None or sum(costs) < best[0]):
            best = (sum(costs), " ".join(window))
    # "street lite" / "streetlite": also try the words run together
    if best is None and size == 1:
        for first, second in zip(words, words[1:]):
            if first + second == key[0]:
                return f"{first} {second}"
    return best[1] if best else None
