"""Lazy multilingual MiniLM: normalized 384-dim embeddings."""
import threading

import config

_lock = threading.Lock()
_model = None


def embed(text: str) -> list[float]:
    global _model
    with _lock:
        if _model is None:
            from sentence_transformers import SentenceTransformer

            _model = SentenceTransformer(config.EMBED_MODEL, device=config.resolve_device(),
                                         local_files_only=config.OFFLINE_MODE)
        vector = _model.encode(text, normalize_embeddings=True)
    return [float(x) for x in vector]


_cache: dict[str, list[float]] = {}  # keyword vectors rarely change


def most_similar(phrases: list[str], words: list[str]) -> tuple[str, str, float] | None:
    """(report phrase, keyword, cosine) for the closest pair."""
    if not phrases or not words:
        return None
    missing = [w for w in words if w not in _cache]
    if missing:
        embed(missing[0])  # loads the model
        with _lock:
            for word, vector in zip(missing, _model.encode(missing, normalize_embeddings=True)):
                _cache[word] = [float(x) for x in vector]
    with _lock:
        vectors = _model.encode(phrases, normalize_embeddings=True)
    best = max((float(sum(a * b for a, b in zip(v, _cache[w]))), p, w)
               for p, v in zip(phrases, vectors) for w in words)
    return best[1], best[2], best[0]
