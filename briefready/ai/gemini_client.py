"""
ai/gemini_client.py  -  Stage 3: the call to Gemini

Owner: Sneha

Job: send the prompts, get back a validated `ExtractionResult`, and turn EVERY possible failure
into one of the two exceptions in ai/errors.py so the backend never sees raw SDK errors.

What can go wrong, and what we do:
    Gemini returns broken / empty / wrong-shape JSON  -> retry, then AIBadResponseError (HTTP 502)
    Rate limit (429) or server error (5xx), timeout,
        network drop                                  -> retry with backoff, then AIUnavailableError (503)
    Bad key / wrong model name (400, 401, 403, 404)   -> do NOT retry (it can never work), AIUnavailableError

PRIVACY: we never log prompts or responses, because they contain the client's private message.
We log only status codes, attempt numbers and token counts.
"""

import asyncio
import logging
import re

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, ValidationError

from ai import config
from ai.errors import AIBadResponseError, AIError, AIUnavailableError
from ai.schemas import ConflictExtractionResult, ExtractionResult, PlanExtractionResult, ReplyExtractionResult

logger = logging.getLogger(__name__)

# HTTP codes worth retrying: the request was fine, the service was busy or hiccuped.
_RETRYABLE_HTTP = {429, 500, 502, 503, 504}

# Wait 1s before the 2nd attempt, 2s before the 3rd. Tests pass their own `sleep` so they run instantly.
BACKOFF_BASE_SECONDS = 1.0

# One shared client for the whole process (creating it per request would be slow).
_client: genai.Client | None = None


def _get_client() -> genai.Client:
    global _client
    if _client is None:
        _client = genai.Client(
            api_key=config.get_api_key(),                       # raises AIUnavailableError if not configured
            http_options=types.HttpOptions(timeout=config.REQUEST_TIMEOUT_SECONDS * 1000),  # SDK wants milliseconds
        )
    return _client


def _build_config(
    system_prompt: str,
    response_schema: type[BaseModel] = ExtractionResult,
) -> types.GenerateContentConfig:
    """Everything that controls HOW Gemini answers."""
    kwargs = dict(
        system_instruction=system_prompt,
        response_mime_type="application/json",     # "answer with JSON only"
        response_schema=response_schema,           # ...in exactly this shape (Gemini enforces the structure)
    )
    # Replaces the old "temperature 0.0" (current models ignore temperature). Skipped if blank.
    if config.THINKING_LEVEL:
        kwargs["thinking_config"] = types.ThinkingConfig(thinking_level=config.THINKING_LEVEL)
    return types.GenerateContentConfig(**kwargs)


_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)


def _parse(response, schema_cls: type[BaseModel] = ExtractionResult):
    """
    Turn a Gemini response into the target Pydantic schema, or raise (ValidationError / ValueError)
    so the caller can retry. Our own Pydantic validation is the final judge of the shape.
    """
    parsed = getattr(response, "parsed", None)       # the SDK pre-parses when it can
    if isinstance(parsed, schema_cls):
        return parsed

    text = getattr(response, "text", None)
    if not text or not text.strip():
        raise ValueError("empty response (blocked, truncated or no candidates)")
    # Belt and braces: strip ```json fences in case the model added them despite the JSON mime type.
    return schema_cls.model_validate_json(_FENCE_RE.sub("", text.strip()))


def _log_usage(response, attempt: int) -> None:
    """Token counts let us measure real cost per audit (the Round 1 plan only estimated it)."""
    usage = getattr(response, "usage_metadata", None)
    if usage is not None:
        logger.info(
            "gemini ok attempt=%s model=%s input_tokens=%s output_tokens=%s thinking_tokens=%s",
            attempt, config.MODEL_NAME,
            getattr(usage, "prompt_token_count", None),
            getattr(usage, "candidates_token_count", None),
            getattr(usage, "thoughts_token_count", None),
        )


async def _generate_structured(
    system_prompt: str,
    user_prompt: str,
    response_schema: type[BaseModel],
    *,
    client=None,                # tests inject a fake; production uses the shared real client
    sleep=asyncio.sleep,        # tests inject a no-op so retries do not actually wait
):
    """Call Gemini (with retries) and return a validated Pydantic model. Raises only AIError subclasses."""
    client = client or _get_client()
    gen_config = _build_config(system_prompt, response_schema=response_schema)

    last_error: AIError = AIBadResponseError()
    attempts = config.MAX_RETRIES + 1

    for attempt in range(1, attempts + 1):
        try:
            # wait_for = a second safety net on top of the SDK timeout, so a hung connection can never freeze a request.
            response = await asyncio.wait_for(
                client.aio.models.generate_content(
                    model=config.MODEL_NAME, contents=user_prompt, config=gen_config,
                ),
                timeout=config.REQUEST_TIMEOUT_SECONDS + 5,
            )
            result = _parse(response, schema_cls=response_schema)
            _log_usage(response, attempt)
            return result

        except (ValidationError, ValueError) as exc:        # pydantic's ValidationError is a ValueError
            logger.warning("gemini bad response attempt=%s/%s: %s", attempt, attempts, type(exc).__name__)
            last_error = AIBadResponseError()

        except genai_errors.APIError as exc:
            if exc.code in _RETRYABLE_HTTP:
                logger.warning("gemini http %s attempt=%s/%s", exc.code, attempt, attempts)
                last_error = AIUnavailableError(
                    "The AI service is busy right now. Please try again in a minute."
                    if exc.code == 429 else None
                )
            else:
                # 400/401/403/404 = bad key, wrong model name, malformed request. Retrying cannot fix it.
                logger.error("gemini http %s (not retryable): check GEMINI_API_KEY / GEMINI_MODEL", exc.code)
                raise AIUnavailableError() from exc

        except asyncio.TimeoutError:
            logger.warning("gemini timeout attempt=%s/%s", attempt, attempts)
            last_error = AIUnavailableError()

        except AIError:
            raise

        except Exception as exc:                            # network drop, DNS failure, anything unexpected
            logger.warning("gemini unexpected %s attempt=%s/%s", type(exc).__name__, attempt, attempts)
            last_error = AIUnavailableError()

        if attempt < attempts:
            await sleep(BACKOFF_BASE_SECONDS * 2 ** (attempt - 1))

    raise last_error


async def extract_items(
    system_prompt: str,
    user_prompt: str,
    *,
    client=None,
    sleep=asyncio.sleep,
) -> ExtractionResult:
    """Call Gemini for initial audit extraction."""
    return await _generate_structured(
        system_prompt, user_prompt, ExtractionResult, client=client, sleep=sleep,
    )


async def extract_merge_changes(
    system_prompt: str,
    user_prompt: str,
    *,
    client=None,
    sleep=asyncio.sleep,
) -> ReplyExtractionResult:
    """Call Gemini to propose changes from a follow-up client reply."""
    return await _generate_structured(
        system_prompt, user_prompt, ReplyExtractionResult, client=client, sleep=sleep,
    )


async def extract_plan_tasks(
    system_prompt: str,
    user_prompt: str,
    *,
    client=None,
    sleep=asyncio.sleep,
) -> PlanExtractionResult:
    """Call Gemini to propose builder tasks from confirmed brief items."""
    return await _generate_structured(
        system_prompt, user_prompt, PlanExtractionResult, client=client, sleep=sleep,
    )


async def extract_conflicts(
    system_prompt: str,
    user_prompt: str,
    *,
    client=None,
    sleep=asyncio.sleep,
) -> ConflictExtractionResult:
    """Call Gemini to detect contradictions and feasibility warnings across brief messages."""
    return await _generate_structured(
        system_prompt, user_prompt, ConflictExtractionResult, client=client, sleep=sleep,
    )