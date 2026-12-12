"""Round 3 client reply endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, Header

from ai.schemas import ReplyRequest
from backend.app.errors import APIError
from backend.app.session import get_session_id
from backend.app.services.idempotency_service import execute_once
from backend.app.services.reply_service import (
    SavedMergeProposal,
    create_reply_proposal,
)


router = APIRouter(
    prefix="/api/briefs",
    tags=["Client Replies"],
)


def parse_version(value: str | None) -> int | None:
    if value is None:
        return None

    try:
        version = int(value.strip().strip('"'))

        if version < 1:
            raise ValueError

        return version

    except ValueError:
        raise APIError(
            status_code=422,
            code="INVALID_VERSION",
            message="If-Match must contain a positive version number.",
        )


@router.post(
    "/{brief_id}/replies",
    response_model=SavedMergeProposal,
)
async def propose_client_reply(
    brief_id: str,
    payload: ReplyRequest,
    session_id: Annotated[str, Depends(get_session_id)],
    if_match: Annotated[
        str | None, Header(alias="If-Match")
    ] = None,
    idempotency_key: Annotated[
        str | None, Header(alias="Idempotency-Key")
    ] = None,
) -> SavedMergeProposal:

    expected_version = parse_version(if_match)

    async def execute():
        return await create_reply_proposal(
            brief_id=brief_id,
            session_id=session_id,
            reply_text=payload.reply_text,
            expected_version=expected_version,
        )

    return await execute_once(
        session_id=session_id,
        operation=f"reply:{brief_id}",
        key=idempotency_key,
        payload={
            **payload.model_dump(mode="json"),
            "expected_version": expected_version,
        },
        execute=execute,
        response_model=SavedMergeProposal,
    )


from fastapi import Response
from ai.schemas import ApplyMergeRequest, Brief

from backend.app.services.reply_service import (
    apply_reply_proposal,
    reject_reply_proposal,
)


@router.post(
    "/{brief_id}/replies/{proposal_id}/apply",
    response_model=Brief,
)
async def apply_client_reply(
    brief_id: str,
    proposal_id: str,
    payload: ApplyMergeRequest,
    session_id: Annotated[str, Depends(get_session_id)],
    response: Response,
    if_match: Annotated[
        str | None, Header(alias="If-Match")
    ] = None,
) -> Brief:

    brief = await apply_reply_proposal(
        brief_id=brief_id,
        session_id=session_id,
        proposal_id=proposal_id,
        approved_change_ids=payload.approved_change_ids,
        expected_version=parse_version(if_match),
    )

    response.headers["ETag"] = f'"{brief.version}"'

    return brief


@router.post(
    "/{brief_id}/replies/{proposal_id}/reject",
    response_model=SavedMergeProposal,
)
async def reject_client_reply(
    brief_id: str,
    proposal_id: str,
    session_id: Annotated[str, Depends(get_session_id)],
    if_match: Annotated[
        str | None, Header(alias="If-Match")
    ] = None,
) -> SavedMergeProposal:

    return await reject_reply_proposal(
        brief_id=brief_id,
        session_id=session_id,
        proposal_id=proposal_id,
        expected_version=parse_version(if_match),
    )
