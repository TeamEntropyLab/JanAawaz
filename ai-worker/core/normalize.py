"""Digit conversion and text cleanup."""
import re
import unicodedata

_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
_INVISIBLE = re.compile(r"[\u200b-\u200f\ufeff]")


def clean_text(text: str) -> str:
    text = unicodedata.normalize("NFC", text or "")
    text = _INVISIBLE.sub("", text.translate(_DIGITS))
    return re.sub(r"\s+", " ", text).strip()
