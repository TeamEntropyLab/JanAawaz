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

