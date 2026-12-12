"""
Tests for ai/gemini_client.py   (run from repo root: pytest ai/tests/test_gemini_client.py -v)

No real API calls: a fake client plays back scripted outcomes (a response or an exception),
so we can test retries and error mapping without a key, network or money.
"""

import asyncio
from types import SimpleNamespace

import pytest
from google.genai import errors as genai_errors

from ai import config, gemini_client
from ai.errors import AIBadResponseError, AIUnavailableError
from ai.schemas import ConflictExtractionResult, ExtractionResult, PlanExtractionResult, ReplyExtractionResult

GOOD_JSON = ExtractionResult(items=[], questions=[]).model_dump_json()


class FakeModels:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.calls = []

    async def generate_content(self, **kwargs):
        self.calls.append(kwargs)
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome


def make_client(*outcomes):
    return SimpleNamespace(aio=SimpleNamespace(models=FakeModels(outcomes)))


def reply(text=GOOD_JSON, parsed=None):
    return SimpleNamespace(text=text, parsed=parsed, usage_metadata=None)


def api_error(code):
    cls = genai_errors.ServerError if code >= 500 else genai_errors.ClientError
    return cls(code, {"error": {"message": "boom", "status": "X"}})


async def _no_sleep(_seconds):
    pass


def run(client, sleeps=None):
    async def recording_sleep(s):
        if sleeps is not None:
            sleeps.append(s)
    return asyncio.run(gemini_client.extract_items("system", "user", client=client, sleep=recording_sleep))


# ---------- success paths ---------------------------------------------------------

def test_valid_json_text_is_parsed():
    assert isinstance(run(make_client(reply())), ExtractionResult)


def test_sdk_preparsed_object_is_used_directly():
    obj = ExtractionResult(items=[], questions=[])
    assert run(make_client(reply(text=None, parsed=obj))) is obj


def test_markdown_fences_are_stripped():
    assert isinstance(run(make_client(reply("```json\n" + GOOD_JSON + "\n```"))), ExtractionResult)


def test_request_uses_schema_model_and_json_mode():
    client = make_client(reply())
    run(client)
    call = client.aio.models.calls[0]
    assert call["model"] == config.MODEL_NAME and call["contents"] == "user"
    cfg = call["config"]
    assert cfg.response_schema is ExtractionResult
    assert cfg.response_mime_type == "application/json"
    assert cfg.system_instruction == "system"


def test_thinking_level_is_sent_and_can_be_switched_off(monkeypatch):
    monkeypatch.setattr(config, "THINKING_LEVEL", "low")
    assert gemini_client._build_config("s").thinking_config.thinking_level.value.lower() == "low"
    monkeypatch.setattr(config, "THINKING_LEVEL", "")
    assert gemini_client._build_config("s").thinking_config is None


# ---------- retries -----------------------------------------------------------------

def test_invalid_json_is_retried_then_succeeds():
    client = make_client(reply("{not json"), reply())
    assert isinstance(run(client), ExtractionResult)
    assert len(client.aio.models.calls) == 2


def test_wrong_shape_json_counts_as_bad_response():
    client = make_client(*[reply('{"items": "nope"}')] * 3)
    with pytest.raises(AIBadResponseError):
        run(client)


def test_empty_answer_is_a_bad_response_after_all_retries():
    client = make_client(*[reply(text="")] * 3)
    with pytest.raises(AIBadResponseError):
        run(client)
    assert len(client.aio.models.calls) == config.MAX_RETRIES + 1


def test_server_error_is_retried_then_succeeds():
    assert isinstance(run(make_client(api_error(503), reply())), ExtractionResult)


def test_persistent_server_error_becomes_unavailable():
    with pytest.raises(AIUnavailableError):
        run(make_client(*[api_error(500)] * 3))


def test_rate_limit_gives_a_busy_message():
    with pytest.raises(AIUnavailableError) as exc:
        run(make_client(*[api_error(429)] * 3))
    assert "busy" in exc.value.message


def test_timeout_is_retried():
    assert isinstance(run(make_client(asyncio.TimeoutError(), reply())), ExtractionResult)


def test_unexpected_network_error_is_retried_then_mapped():
    with pytest.raises(AIUnavailableError):
        run(make_client(*[ConnectionError("dns")] * 3))


def test_backoff_doubles_between_attempts():
    sleeps = []
    with pytest.raises(AIUnavailableError):
        run(make_client(*[api_error(503)] * 3), sleeps)
    assert sleeps == [1.0, 2.0]                                 # no sleep after the final attempt


# ---------- errors that must NOT be retried ----------------------------------------

@pytest.mark.parametrize("code", [400, 401, 403, 404])
def test_bad_key_or_model_is_not_retried(code):
    client = make_client(api_error(code), reply())
    with pytest.raises(AIUnavailableError):
        run(client)
    assert len(client.aio.models.calls) == 1


def test_user_messages_never_leak_internals():
    with pytest.raises(AIUnavailableError) as exc:
        run(make_client(api_error(401)))
    assert "boom" not in exc.value.message and "401" not in exc.value.message


def test_missing_api_key_is_reported_cleanly(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(gemini_client, "_client", None)
    with pytest.raises(AIUnavailableError):
        asyncio.run(gemini_client.extract_items("s", "u"))


def test_extract_merge_changes_uses_reply_schema():
    good_merge = ReplyExtractionResult(changes=[], questions=[]).model_dump_json()
    client = make_client(reply(text=good_merge))
    out = asyncio.run(gemini_client.extract_merge_changes("sys", "usr", client=client, sleep=_no_sleep))
    assert isinstance(out, ReplyExtractionResult)
    assert client.aio.models.calls[0]["config"].response_schema is ReplyExtractionResult


def test_extract_plan_tasks_uses_plan_schema():
    good_plan = PlanExtractionResult(tasks=[]).model_dump_json()
    client = make_client(reply(text=good_plan))
    out = asyncio.run(gemini_client.extract_plan_tasks("sys", "usr", client=client, sleep=_no_sleep))
    assert isinstance(out, PlanExtractionResult)
    assert client.aio.models.calls[0]["config"].response_schema is PlanExtractionResult


def test_extract_conflicts_uses_conflict_schema():
    good_conflicts = ConflictExtractionResult(conflicts=[]).model_dump_json()
    client = make_client(reply(text=good_conflicts))
    out = asyncio.run(gemini_client.extract_conflicts("sys", "usr", client=client, sleep=_no_sleep))
    assert isinstance(out, ConflictExtractionResult)
    assert client.aio.models.calls[0]["config"].response_schema is ConflictExtractionResult