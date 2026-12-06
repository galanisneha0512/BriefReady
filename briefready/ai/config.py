"""
ai/config.py  -  settings for the AI module

Owner: Sneha

Secrets come from environment variables, never from code. For local work,
put them in `ai/.env` (or `backend/.env`); both are git-ignored. In production
(Render) they are set in the dashboard, so no .env file exists and
load_dotenv() simply does nothing.

CHANGED FROM THE ROUND 1 PLAN (mention this in the Round 2 PDF, "changes made to the plan"):
    1. Model: the plan said gemini-2.5-flash. Google has deprecated it (API calls to it are
       now silently re-routed to a different model), so we name a current model ourselves.
    2. Temperature: current Gemini models ignore `temperature`/`top_p`/`top_k`. The plan's
       "temperature 0.0" is therefore replaced by three other things that make the output
       dependable: a strict JSON schema, a low `thinking_level`, and our own verifier.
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

# Overridable by env var, because Google retires models regularly: if this one is
# retired we change ONE variable on Render instead of redeploying code.
# Fallback if it is not available to your key: gemini-3.5-flash-lite (cheaper, lighter).
MODEL_NAME: str = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")

# How much the model "thinks" before answering: "low" | "medium" | "high".
# Our job (find phrases, classify them) is not deep reasoning, and every second of
# thinking is time a judge spends staring at a spinner, so we default to "low".
# Set GEMINI_THINKING_LEVEL=none to send no thinking setting at all (for a model that
# does not accept one). Note: "minimal" is NOT supported by gemini-3.8-flash.
_level = os.getenv("GEMINI_THINKING_LEVEL", "low").strip().lower()
THINKING_LEVEL: str = "" if _level in ("", "none") else _level

# Seconds before we give up on Gemini (converted to milliseconds in gemini_client.py).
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
        # User-safe message; the developer hint: set GEMINI_API_KEY in ai/.env locally,
        # or in the Render dashboard in production.
        raise AIUnavailableError("The AI service is not configured. Please try again later.")
    return key