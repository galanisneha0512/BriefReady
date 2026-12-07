import logging
import asyncio

from google import genai
from google.genai import errors, types

from ai import config
from ai.gemini_client import _build_config

logger = logging.getLogger("uvicorn.error")


async def run_gemini_diagnostic():
    logger.info("GEMINI DIAGNOSTIC START")
    logger.info("Model: %r", config.MODEL_NAME)
    logger.info("Thinking: %r", config.THINKING_LEVEL)

    try:
        client = genai.Client(
            api_key=config.get_api_key(),
            http_options=types.HttpOptions(timeout=15000),
        )

        await asyncio.wait_for(
            client.aio.models.generate_content(
                model=config.MODEL_NAME,
                contents="I need a website for my bakery.",
                config=_build_config("Extract the client requirements."),
            ),
            timeout=20,
        )

        logger.info("GEMINI DIAGNOSTIC SUCCESS")

    except errors.APIError as exc:
        message = str(exc.message)
        key = config.get_api_key()
        if key:
            message = message.replace(key, "[REDACTED]")

        logger.error(
            "GEMINI DIAGNOSTIC FAILED: HTTP %s - %s",
            exc.code,
            message,
        )

    except Exception as exc:
        logger.error(
            "GEMINI DIAGNOSTIC FAILED: %s",
            type(exc).__name__,
        )

    logger.info("GEMINI DIAGNOSTIC END")
