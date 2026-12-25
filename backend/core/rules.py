"""Loads data/categories.json, the single source of truth for every tunable rule.

The officer console's keyword editor stores overrides of the keyword lists in the
database; everything else (radii, windows, weights, thresholds, modifiers) is read here.
Restart the backend after editing the file.
"""
import json

import config

with open(config.DATA_DIR / "categories.json", encoding="utf-8") as f:
    RULES = json.load(f)

SETTINGS = RULES["settings"]
MERGE = SETTINGS["merge"]
PRIORITY = SETTINGS["priority"]
FUZZY = SETTINGS["fuzzy"]
MODIFIERS = RULES["modifiers"]
CATEGORY_RULES = RULES["categories"]
CATEGORIES = list(CATEGORY_RULES)  # file order is the final tie-break

_CANONICAL = {word.lower(): group[0] for group in RULES["synonym_groups"] for word in group}


def category(name: str) -> dict:
    return CATEGORY_RULES.get(name, CATEGORY_RULES["other"])


def canonical(word: str) -> str:
    """One name for a concept across English, romanised Nepali and Devanagari."""
    return _CANONICAL.get(word.lower(), word.lower())
