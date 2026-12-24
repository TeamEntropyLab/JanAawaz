"""Central configuration. Every value can be overridden via environment / .env."""
import os
from pathlib import Path

try:
    from dotenv import load_dotenv
except ImportError:  # lets the pure-Python tests run without any installs
    def load_dotenv(*_args, **_kwargs):
        return False

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes"}


DATA_DIR = BASE_DIR / "data"

# --- Merging and scoring (see FORMULAS.md) ---
CLUSTER_RADIUS_M = float(os.getenv("CLUSTER_RADIUS_M", "200"))
SIMILARITY_THRESHOLD = float(os.getenv("SIMILARITY_THRESHOLD", "0.72"))
CROWD_STEP = float(os.getenv("CROWD_STEP", "0.15"))
CROWD_MULTIPLIER_CAP = float(os.getenv("CROWD_MULTIPLIER_CAP", "2.0"))
URGENT_SEVERITY = int(os.getenv("URGENT_SEVERITY", "8"))  # severity >= this goes on top
DELAY_DAYS = int(os.getenv("DELAY_DAYS", "7"))            # public "delayed" figure

# --- Models ---
ASR_MODEL = os.getenv("ASR_MODEL", "DOAIxILPRL-KU/nepalienglish-codemix-model-small")
HF_TOKEN = os.getenv("HF_TOKEN", "")  # the ASR repo is gated
# Nepali -> English for officer reports. Licence: CC-BY-NC 4.0 (non-commercial use only).
TRANSLATE_MODEL = os.getenv("TRANSLATE_MODEL", "facebook/nllb-200-distilled-600M")
EMBED_MODEL = os.getenv("EMBED_MODEL", "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")
DEVICE = os.getenv("DEVICE", "auto")  # auto | cpu | cuda
OFFLINE_MODE = _bool("OFFLINE_MODE", False)
if OFFLINE_MODE:
    os.environ["HF_HUB_OFFLINE"] = "1"

# --- Database (Supabase). Leave both empty to keep data in memory. ---
SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip()
SUPABASE_SECRET_KEY = os.getenv("SUPABASE_SECRET_KEY", "").strip()

# --- Auth and limits ---
OTP_MODE = os.getenv("OTP_MODE", "")  # "mock" accepts DEMO_OTP; anything else rejects it
API_KEY = os.getenv("AI_WORKER_API_KEY", "")
PHONE_HASH_PEPPER = os.getenv("PHONE_HASH_PEPPER", "")
OFFICER_PASSCODE = os.getenv("OFFICER_PASSCODE", "")
DEMO_OTP = os.getenv("DEMO_OTP", "111111")  # MOCK: replace with a real SMS provider
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]
MAX_AUDIO_BYTES = 15 * 1024 * 1024
MAX_AUDIO_SECONDS = 180


def resolve_device() -> str:
    if DEVICE == "cpu":
        return "cpu"
    try:
        import torch

        return "cuda" if torch.cuda.is_available() else "cpu"
    except Exception:
        return "cpu"
