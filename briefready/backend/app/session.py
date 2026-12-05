from typing import Annotated
from uuid import UUID

from fastapi import Header, HTTPException


def get_session_id(
    x_session_id: Annotated[
        str | None,
        Header(alias="X-Session-Id"),
    ] = None,
) -> str:

    if not x_session_id:
        raise HTTPException(
            status_code=422,
            detail="X-Session-Id header is required.",
        )

    try:
        session_id = UUID(x_session_id)

    except ValueError:
        raise HTTPException(
            status_code=422,
            detail="X-Session-Id must be a valid UUID.",
        )

    return str(session_id)