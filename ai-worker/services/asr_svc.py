"""Nepali-English code-mixed speech to text (fine-tuned Whisper small, via Transformers).

The model writes what was said; it does NOT translate to English.
"""
import io
import threading

import numpy as np

import config

RATE = 16_000
WINDOW_S = 30          # Whisper reads at most 30 s at a time
SEARCH_S = 5           # cut long audio at the quietest moment in the last 5 s of a window
SILENCE_RMS = 0.003    # skip near-silent pieces, where Whisper tends to invent text

_lock = threading.Lock()
_loaded = None  # (processor, model, device)


def load():
    global _loaded
    if _loaded is None:
        from transformers import WhisperForConditionalGeneration, WhisperProcessor

        options = {"token": config.HF_TOKEN or None, "local_files_only": config.OFFLINE_MODE}
        device = config.resolve_device()
        processor = WhisperProcessor.from_pretrained(config.ASR_MODEL, **options)
        model = WhisperForConditionalGeneration.from_pretrained(config.ASR_MODEL, **options)
        _loaded = (processor, model.to(device).eval(), device)
    return _loaded


def decode(data: bytes) -> np.ndarray:
    """Any browser recording (webm, mp4, ogg) -> 16 kHz mono float32, all in memory."""
    import av

    pieces, total = [], 0
    try:
        with av.open(io.BytesIO(data)) as container:
            resampler = av.AudioResampler(format="flt", layout="mono", rate=RATE)
            for frame in container.decode(audio=0):
                for out in resampler.resample(frame):
                    pieces.append(out.to_ndarray().reshape(-1))
                    total += pieces[-1].size
                if total > config.MAX_AUDIO_SECONDS * RATE:
                    raise ValueError("Recording is too long")
            pieces += [o.to_ndarray().reshape(-1) for o in resampler.resample(None)]
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Not a readable recording") from exc
    if not pieces:
        raise ValueError("The recording has no audio")
    return np.concatenate(pieces).astype(np.float32)


def split(audio: np.ndarray) -> list[np.ndarray]:
    window, search, frame = WINDOW_S * RATE, SEARCH_S * RATE, RATE // 50
    pieces = []
    while audio.size > window:
        tail = audio[window - search: window]
        energy = np.square(tail[: tail.size // frame * frame].reshape(-1, frame)).mean(axis=1)
        cut = window - search + int(energy.argmin()) * frame + frame // 2
        pieces.append(audio[:cut])
        audio = audio[cut:]
    return pieces + [audio]


def transcribe(data: bytes) -> str:
    import torch

    audio = decode(data)
    with _lock:
        processor, model, device = load()
        texts = []
        for piece in split(audio):
            if piece.size < RATE // 4 or np.sqrt(np.mean(np.square(piece))) < SILENCE_RMS:
                continue
            features = processor(piece, sampling_rate=RATE, return_tensors="pt").input_features
            with torch.no_grad():
                ids = model.generate(features.to(device), language="ne", task="transcribe")
            texts.append(processor.batch_decode(ids, skip_special_tokens=True)[0].strip())
    return " ".join(t for t in texts if t)
