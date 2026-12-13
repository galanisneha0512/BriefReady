"""Private share management and public read-only access."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header, Response

from backend.app.session import get_session_id
from backend.app.routers.replies import parse_version

from backend.app.services.freeze_service import FrozenBrief

from backend.app.services.share_service import (
    ShareRequest,
    ShareResponse,
    create_share,
    revoke_share,
    get_shared_brief,
)


router = APIRouter(
    prefix="/api",
    tags=["Freeze and Share"],
)


@router.post(
    "/briefs/{brief_id}/shares",
    response_model=ShareResponse,
)
async def create_brief_share(
    brief_id: str,
    payload: ShareRequest,
    session_id: Annotated[str, Depends(get_session_id)],
    response: Response,
    if_match: Annotated[
        str | None, Header(alias="If-Match")
    ] = None,
) -> ShareResponse:

    response.headers["Cache-Control"] = "no-store"

    return await create_share(
        brief_id=brief_id,
        session_id=session_id,
        payload=payload,
        expected_version=parse_version(if_match),
    )


@router.delete(
    "/shares/{token}",
    status_code=204,
)
async def delete_share(
    token: str,
    session_id: Annotated[str, Depends(get_session_id)],
) -> Response:

    await revoke_share(token, session_id)

    return Response(status_code=204)


@router.get(
    "/shared/{token}",
    response_model=FrozenBrief,
)
async def retrieve_shared_brief(
    token: str,
    response: Response,
) -> FrozenBrief:

    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Robots-Tag"] = "noindex, nofollow"

    return await get_shared_brief(token)


from backend.app.services.share_service import (
    ShareSummary,
    list_active_shares,
    revoke_share_by_id,
)


@router.get(
    "/briefs/{brief_id}/shares",
    response_model=list[ShareSummary],
)
async def retrieve_active_shares(
    brief_id: str,
    session_id: Annotated[str, Depends(get_session_id)],
    response: Response,
) -> list[ShareSummary]:

    response.headers["Cache-Control"] = "no-store"

    return await list_active_shares(
        brief_id,
        session_id,
    )


@router.delete(
    "/briefs/{brief_id}/shares/{share_id}",
    status_code=204,
)
async def delete_share_by_id(
    brief_id: str,
    share_id: str,
    session_id: Annotated[str, Depends(get_session_id)],
) -> Response:

    await revoke_share_by_id(
        brief_id,
        share_id,
        session_id,
    )

    return Response(status_code=204)
