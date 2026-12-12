"""Round 3 conflict detection endpoint."""

from typing import Annotated

from fastapi import APIRouter, Depends

from ai.schemas import ConflictReport
from backend.app.session import get_session_id

from backend.app.services.conflict_service import (
    get_or_generate_conflicts,
)


router = APIRouter(
    prefix="/api/briefs",
    tags=["Conflict Detection"],
)


@router.get(
    "/{brief_id}/conflicts",
    response_model=ConflictReport,
)
async def retrieve_conflicts(
    brief_id: str,
    session_id: Annotated[str, Depends(get_session_id)],
) -> ConflictReport:

    return await get_or_generate_conflicts(
        brief_id=brief_id,
        session_id=session_id,
    )
