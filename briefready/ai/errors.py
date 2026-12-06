"""
ai/errors.py  -  the ONLY exceptions the AI module raises to the outside world.

Owner: Sneha

WHY THIS FILE EXISTS
    Kajol's backend must turn AI failures into HTTP responses without knowing
    anything about Gemini. So the AI module promises: "I raise one of these
    three errors and nothing else." Each carries a `code` that is identical to
    the error code in docs/API_CONTRACT.md, so the backend just maps:

        exc.code             HTTP status
        -------------------  -----------
        EMPTY_INPUT          422
        INPUT_TOO_LONG       422
        AI_BAD_RESPONSE      502
        AI_UNAVAILABLE       503
        INTERNAL_ERROR       500   (anything unexpected)

    `message` is SAFE TO SHOW TO USERS: it never contains API keys, raw
    Gemini errors or stack traces. Log the technical details with `logging`
    where the error happens; keep them out of the message.
"""


class AIError(Exception):
    """Base class. Catch this one in the backend to handle every AI failure."""

    code = "INTERNAL_ERROR"
    default_message = "Something went wrong while analysing the request."

    def __init__(self, message: str | None = None):
        self.message = message or self.default_message
        super().__init__(self.message)


class InvalidInputError(AIError):
    """The message is unusable (e.g. it is empty once invisible characters are removed)."""

    code = "EMPTY_INPUT"
    default_message = "Please paste a client message."


class InputTooLongError(InvalidInputError):
    """Longer than schemas.MAX_RAW_TEXT_CHARS. A subclass, so `except InvalidInputError` still catches it."""

    code = "INPUT_TOO_LONG"
    default_message = "That message is too long. Please shorten it and try again."


class AIBadResponseError(AIError):
    """Gemini answered, but not with usable JSON, even after retries."""

    code = "AI_BAD_RESPONSE"
    default_message = "The AI returned an unreadable answer. Please try again."


class AIUnavailableError(AIError):
    """Gemini could not be reached, timed out, ran out of quota, or is not configured."""

    code = "AI_UNAVAILABLE"
    default_message = "The AI service is unavailable right now. Please try again in a moment."