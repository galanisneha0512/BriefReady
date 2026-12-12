"""Round 3 scope baseline endpoint."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header

from backend.app.session import get_session_id
from backend.app.routers.replies import parse_version

from backend.app.services.freeze_service import (
    FrozenBrief,
    freeze_brief,
)


router = APIRouter(
    prefix="/api/briefs",
    tags=["Freeze and Share"],
)


@router.post(
    "/{brief_id}/freeze",
    response_model=FrozenBrief,
)
async def create_frozen_brief(
    brief_id: str,
    session_id: Annotated[str, Depends(get_session_id)],
    if_match: Annotated[
        str | None, Header(alias="If-Match")
    ] = None,
) -> FrozenBrief:

    return await freeze_brief(
        brief_id=brief_id,
        session_id=session_id,
        expected_version=parse_version(if_match),
    )
