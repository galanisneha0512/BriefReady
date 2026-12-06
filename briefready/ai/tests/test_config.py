"""Tests for ai/config.py and ai/errors.py"""

import pytest

from ai import config
from ai.errors import AIBadResponseError, AIError, AIUnavailableError, InputTooLongError, InvalidInputError


def test_missing_api_key_raises_a_user_safe_error(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with pytest.raises(AIUnavailableError) as exc:
        config.get_api_key()
    assert "GEMINI" not in exc.value.message          # no internals leaked to users


def test_api_key_is_read_and_trimmed(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "  abc123  ")
    assert config.get_api_key() == "abc123"


def test_error_codes_match_the_api_contract():
    assert InvalidInputError().code == "EMPTY_INPUT"
    assert InputTooLongError().code == "INPUT_TOO_LONG"
    assert issubclass(InputTooLongError, InvalidInputError)
    assert AIBadResponseError().code == "AI_BAD_RESPONSE"
    assert AIUnavailableError().code == "AI_UNAVAILABLE"
    assert issubclass(AIUnavailableError, AIError)    # backend can catch the base class


def test_custom_message_overrides_default():
    assert AIError("custom").message == "custom"