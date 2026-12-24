"""Nepali / mixed text -> English with NLLB-200, running locally."""
import re
import threading

import config

_DEVANAGARI = re.compile(r"[\u0900-\u097F]")
_lock = threading.Lock()
_loaded = None


def load():
    global _loaded
    with _lock:
        if _loaded is None:
            from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

            options = {"local_files_only": config.OFFLINE_MODE}
            tokenizer = AutoTokenizer.from_pretrained(config.TRANSLATE_MODEL, src_lang="npi_Deva", **options)
            model = AutoModelForSeq2SeqLM.from_pretrained(config.TRANSLATE_MODEL, **options)
            device = config.resolve_device()
            _loaded = (tokenizer, model.to(device).eval(), device)
    return _loaded


def to_english(text: str) -> str:
    if not _DEVANAGARI.search(text):
        return text  # already Latin script
    import torch

    tokenizer, model, device = load()
    with _lock, torch.no_grad():
        inputs = tokenizer(text, return_tensors="pt", truncation=True, max_length=512).to(device)
        output = model.generate(**inputs, forced_bos_token_id=tokenizer.convert_tokens_to_ids("eng_Latn"),
                                max_new_tokens=256, num_beams=4, no_repeat_ngram_size=3)
    return tokenizer.batch_decode(output, skip_special_tokens=True)[0].strip()
