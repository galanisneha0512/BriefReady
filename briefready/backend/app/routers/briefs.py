from typing import Annotated
from datetime import datetime

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel

from ai.schemas import ProjectType
from backend.app.session import get_session_id
from backend.app.services.brief_repo import list_briefs

from ai.schemas import Brief
from backend.app.errors import APIError
from backend.app.services.brief_repo import get_brief

from ai.schemas import BriefUpdate
from backend.app.services.brief_repo import update_brief

from fastapi import Response
from backend.app.services.brief_repo import delete_brief


router = APIRouter(
    prefix="/api/briefs",
    tags=["Briefs"],
)


class BriefSummary(BaseModel):
    """Lightweight representation of a saved brief."""

    id: str
    created_at: datetime
    project_type: ProjectType
    readiness_score: int
    preview: str


class BriefListResponse(BaseModel):
    """Response containing the session's brief history."""

    briefs: list[BriefSummary]


@router.get("", response_model=BriefListResponse)
async def get_brief_history(
    session_id: Annotated[str, Depends(get_session_id)],
) -> BriefListResponse:
    """Return saved briefs belonging to the current session."""

    briefs = await list_briefs(session_id)

    summaries = []

    for brief in briefs:
        preview = brief.raw_text[:100]

        if len(brief.raw_text) > 100:
            preview += "..."

        summaries.append(
            BriefSummary(
                id=brief.id,
                created_at=brief.created_at,
                project_type=brief.project_type,
                readiness_score=brief.readiness.score,
                preview=preview,
            )
        )

    return BriefListResponse(briefs=summaries)


@router.get("/{brief_id}", response_model=Brief)
async def get_saved_brief(
    brief_id: str,
    session_id: Annotated[str, Depends(get_session_id)],
) -> Brief:
    """Retrieve an individual brief belonging to the current session."""

    brief = await get_brief(brief_id, session_id)

    if brief is None:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Brief not found.",
        )

    return brief


@router.patch("/{brief_id}", response_model=Brief)
async def update_saved_brief(
    brief_id: str,
    payload: BriefUpdate,
    session_id: Annotated[str, Depends(get_session_id)],
    response: Response,
    if_match: Annotated[
        str | None, Header(alias="If-Match")
    ] = None,
) -> Brief:
    """Save user edits while preserving previous versions."""

    expected_version = None

    if if_match is not None:
        value = if_match.strip().strip('"')

        try:
            expected_version = int(value)
            if expected_version < 1:
                raise ValueError
        except ValueError:
            raise APIError(
                status_code=422,
                code="INVALID_VERSION",
                message="If-Match must contain a positive version number.",
            )

    if expected_version is None:
        brief = await update_brief(
            brief_id, session_id, payload
        )
    else:
        brief = await update_brief(
            brief_id,
            session_id,
            payload,
            expected_version=expected_version,
        )

    if brief is None:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Brief not found.",
        )

    response.headers["ETag"] = f'"{brief.version}"'
    return brief


@router.delete("/{brief_id}", status_code=204)
async def delete_saved_brief(
    brief_id: str,
    session_id: Annotated[str, Depends(get_session_id)],
) -> Response:
    """Permanently delete a brief belonging to the current session."""

    deleted = await delete_brief(
        brief_id,
        session_id,
    )

    if not deleted:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Brief not found.",
        )

    return Response(status_code=204)

from backend.app.services.brief_repo import restore_brief_revision


@router.post(
    "/{brief_id}/revisions/{target_version}/restore",
    response_model=Brief,
)
async def restore_saved_revision(
    brief_id: str,
    target_version: int,
    session_id: Annotated[str, Depends(get_session_id)],
    response: Response,
    if_match: Annotated[
        str | None, Header(alias="If-Match")
    ] = None,
) -> Brief:
    """Restore a historical snapshot as a new brief version."""

    if target_version < 1:
        raise APIError(
            status_code=422,
            code="INVALID_VERSION",
            message="Target version must be positive.",
        )

    if if_match is None:
        raise APIError(
            status_code=428,
            code="VERSION_REQUIRED",
            message="If-Match is required to restore a revision.",
        )

    try:
        expected_version = int(if_match.strip().strip('"'))

        if expected_version < 1:
            raise ValueError

    except ValueError:
        raise APIError(
            status_code=422,
            code="INVALID_VERSION",
            message="If-Match must contain a positive version number.",
        )

    brief = await restore_brief_revision(
        brief_id=brief_id,
        session_id=session_id,
        target_version=target_version,
        expected_version=expected_version,
    )

    if brief is None:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Brief not found.",
        )

    response.headers["ETag"] = f'"{brief.version}"'

    return brief
