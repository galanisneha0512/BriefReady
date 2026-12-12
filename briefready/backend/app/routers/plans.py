"""Round 3 milestone planner endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header

from ai.schemas import ProjectPlan
from backend.app.session import get_session_id
from backend.app.routers.replies import parse_version

from backend.app.services.plan_service import (
    generate_and_save_plan,
    get_saved_plan,
)


router = APIRouter(
    prefix="/api/briefs",
    tags=["Milestone Planner"],
)


@router.post(
    "/{brief_id}/plan",
    response_model=ProjectPlan,
)
async def generate_project_plan(
    brief_id: str,
    session_id: Annotated[str, Depends(get_session_id)],
    if_match: Annotated[
        str | None, Header(alias="If-Match")
    ] = None,
) -> ProjectPlan:

    return await generate_and_save_plan(
        brief_id=brief_id,
        session_id=session_id,
        expected_version=parse_version(if_match),
    )


@router.get(
    "/{brief_id}/plan",
    response_model=ProjectPlan,
)
async def retrieve_project_plan(
    brief_id: str,
    session_id: Annotated[str, Depends(get_session_id)],
) -> ProjectPlan:

    return await get_saved_plan(
        brief_id,
        session_id,
    )
