from typing import Annotated
from uuid import UUID

from fastapi import Header

from backend.app.errors import APIError


def get_session_id(
    x_session_id: Annotated[
        str | None,
        Header(alias="X-Session-Id"),
    ] = None,
) -> str:
    """Validate and normalize the guest session identifier."""

    if not x_session_id:
        raise APIError(
            status_code=422,
            code="INVALID_SESSION",
            message="X-Session-Id header is required.",
        )

    try:
        session_id = UUID(x_session_id)

    except ValueError:
        raise APIError(
            status_code=422,
            code="INVALID_SESSION",
            message="X-Session-Id must be a valid UUID.",
        )

    return str(session_id)