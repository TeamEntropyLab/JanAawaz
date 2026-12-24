"""Run once while online. Afterwards you may set OFFLINE_MODE=true.

The speech model is gated: open its Hugging Face page, accept the conditions,
create a read token and put it in .env as HF_TOKEN.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import config  # noqa: E402
from services import asr_svc, embed_svc, translate_svc  # noqa: E402

if config.OFFLINE_MODE:
    sys.exit("Set OFFLINE_MODE=false before downloading.")

asr_svc.load()
embed_svc.embed("ready")
translate_svc.load()
print("All models cached.")
