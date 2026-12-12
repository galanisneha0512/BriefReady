import logging

from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from backend.app.config import settings


logger = logging.getLogger(__name__)


class APIError(Exception):
    """Application error with a standardized API response."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: dict | None = None,
    ):
        super().__init__(message)
        self.details = details
        self.status_code = status_code
        self.code = code
        self.message = message


def error_response(
    status_code: int,
    code: str,
    message: str,
) -> JSONResponse:
    """Build the standard error response."""

    return JSONResponse(
        status_code=status_code,
        content={
            "error": {
                "code": code,
                "message": message,
            }
        },
    )


async def api_error_handler(
    request: Request,
    exc: APIError,
) -> JSONResponse:
    """Convert application exceptions into API responses."""

    error = {
        "code": exc.code,
        "message": exc.message,
    }

    if exc.details is not None:
        error["details"] = exc.details

    return JSONResponse(
        status_code=exc.status_code,
        content={"error": error},
    )


async def validation_error_handler(
    request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    """Convert request validation errors into standard API errors."""

    for error in exc.errors():
        location = error.get("loc", ())
        error_type = error.get("type", "")

        if location == ("body", "raw_text"):

            if error_type in ("string_too_short", "missing"):
                return error_response(
                    status_code=422,
                    code="EMPTY_INPUT",
                    message="Please paste a client message.",
                )

            if error_type == "string_too_long":
                return error_response(
                    status_code=422,
                    code="INPUT_TOO_LONG",
                    message="Client message must not exceed 5,000 characters.",
                )

        if location == ("body", "project_type"):
            return error_response(
                status_code=422,
                code="INVALID_PROJECT_TYPE",
                message="Please select a valid project type.",
            )

    return error_response(
        status_code=422,
        code="VALIDATION_ERROR",
        message="Invalid request data.",
    )


async def http_error_handler(
    request: Request,
    exc: StarletteHTTPException,
) -> JSONResponse:
    """Convert standard HTTP exceptions into API errors."""

    error_codes = {
        400: "BAD_REQUEST",
        401: "UNAUTHORIZED",
        403: "FORBIDDEN",
        404: "NOT_FOUND",
        405: "METHOD_NOT_ALLOWED",
        429: "RATE_LIMITED",
        500: "INTERNAL_ERROR",
    }

    return JSONResponse(
        status_code=exc.status_code,
        headers=exc.headers,
        content={
            "error": {
                "code": error_codes.get(
                    exc.status_code,
                    "HTTP_ERROR",
                ),
                "message": (
                    "An unexpected error occurred. Please try again."
                    if exc.status_code >= 500
                    else str(exc.detail)
                ),
            }
        },
    )


async def unexpected_error_handler(
    request: Request,
    exc: Exception,
) -> JSONResponse:
    """Handle unexpected server errors without exposing internal details."""

    logger.error(
        "Unhandled exception during %s request",
        request.method,
        exc_info=exc,
    )

    response = error_response(
        status_code=500,
        code="INTERNAL_ERROR",
        message="An unexpected error occurred. Please try again.",
    )

    origin = request.headers.get("origin")

    if origin == settings.frontend_origin:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"

    return response