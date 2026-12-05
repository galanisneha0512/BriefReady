"""
ai/config.py  -  settings for the AI module

Owner: Sneha

Secrets come from environment variables, never from code. For local work,
put them in `ai/.env` (or `backend/.env`); both are git-ignored. In production
(Render) they are set in the dashboard, so no .env file exists and
load_dotenv() simply does nothing.
"""

import os
from pathlib import Path

from dotenv import load_dotenv

from ai.errors import AIUnavailableError

_AI_DIR = Path(__file__).resolve().parent
_REPO_ROOT = _AI_DIR.parent

# load_dotenv never overrides a variable that is already set, so real
# environment variables (production) always win over these files (local dev).
load_dotenv(_AI_DIR / ".env")                    # when you run the AI module on its own
load_dotenv(_REPO_ROOT / "backend" / ".env")     # when it runs inside Kajol's backend

# Model name comes from the Round 1 plan. It is overridable by an env var because
# Google retires old model versions; if that happens we change ONE variable on
# Render instead of redeploying code.
MODEL_NAME: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

# Temperature 0.0 = the model picks its most likely answer every time, which is
# what we want for extraction (same message in -> same audit out).
TEMPERATURE: float = 0.0

# Seconds before we give up on Gemini (converted to the SDK's unit in gemini_client.py).
REQUEST_TIMEOUT_SECONDS: int = 30

# Extra attempts when Gemini returns invalid JSON or fails transiently.
MAX_RETRIES: int = 2


def get_api_key() -> str:
    """
    Read the key at CALL time, not import time, so that importing the module
    (e.g. in unit tests that never call Gemini) works without a key.
    """
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        # User-safe message; the developer hint goes in the logs / this comment:
        # set GEMINI_API_KEY in ai/.env locally, or in the Render dashboard.
        raise AIUnavailableError("The AI service is not configured. Please try again later.")
    return key