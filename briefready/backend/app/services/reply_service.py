"""Round 3 client reply proposal persistence."""

from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from ai.errors import AIError
from ai.merger import propose_merge
from ai.schemas import MergeProposal

from backend.app.db import get_database
from backend.app.errors import APIError
from backend.app.rate_limit import RateLimiter
from backend.app.services.analysis_service import AI_ERROR_STATUS_CODES
from backend.app.services.brief_repo import (
    get_brief,
    version_conflict,
)


reply_rate_limiter = RateLimiter(
    max_requests=5,
    window_seconds=60,
)


class SavedMergeProposal(MergeProposal):
    proposal_id: str
    brief_id: str
    base_version: int
    status: Literal["pending", "applied", "rejected"] = "pending"
    created_at: datetime


def get_proposals_collection():
    return get_database()["merge_proposals"]


async def require_brief(brief_id, session_id):
    brief = await get_brief(brief_id, session_id)

    if brief is None:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Brief not found.",
        )

    return brief


async def create_reply_proposal(
    brief_id: str,
    session_id: str,
    reply_text: str,
    expected_version: int | None = None,
) -> SavedMergeProposal:

    brief = await require_brief(brief_id, session_id)

    if (
        expected_version is not None
        and expected_version != brief.version
    ):
        raise version_conflict(brief)

    reply_rate_limiter.check(session_id)

    try:
        proposal = await propose_merge(
            brief,
            reply_text,
        )

    except AIError as exc:
        status = AI_ERROR_STATUS_CODES.get(exc.code, 500)

        raise APIError(
            status_code=status,
            code=exc.code if status != 500 else "INTERNAL_ERROR",
            message=(
                exc.message if status != 500
                else "Unable to generate reply proposal."
            ),
        ) from exc

    # The AI call may take time. Check for intervening edits.
    latest = await require_brief(brief_id, session_id)

    if latest.version != brief.version:
        raise version_conflict(latest)

    received_at = datetime.now(timezone.utc)

    proposal = proposal.model_copy(
        update={
            "message": proposal.message.model_copy(
                update={"received_at": received_at}
            )
        }
    )

    saved = SavedMergeProposal(
        **proposal.model_dump(),
        proposal_id=str(uuid4()),
        brief_id=brief_id,
        base_version=brief.version,
        status="pending",
        created_at=datetime.now(timezone.utc),
    )

    document = saved.model_dump(mode="json")
    document["_id"] = saved.proposal_id
    document["session_id"] = session_id
    document["created_at"] = saved.created_at

    await get_proposals_collection().insert_one(document)

    return saved


from bson import ObjectId
from pymongo import ReturnDocument

from ai.merger import apply_merge
from ai.schemas import AnalysisResult, Brief
from ai.errors import InvalidInputError

from backend.app.services.brief_repo import (
    _document_to_brief,
    version_query,
)


async def load_merge_context(
    brief_id,
    session_id,
    proposal_id,
    transaction,
):
    database = get_database()

    if not ObjectId.is_valid(brief_id):
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Brief not found.",
        )

    brief_query = {
        "_id": ObjectId(brief_id),
        "session_id": session_id,
    }

    document = await database["briefs"].find_one(
        brief_query,
        session=transaction,
    )

    if document is None:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Brief not found.",
        )

    proposal_query = {
        "_id": proposal_id,
        "brief_id": brief_id,
        "session_id": session_id,
    }

    proposal_document = await database[
        "merge_proposals"
    ].find_one(
        proposal_query,
        session=transaction,
    )

    if proposal_document is None:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Reply proposal not found.",
        )

    return (
        _document_to_brief(document),
        SavedMergeProposal.model_validate(proposal_document),
        brief_query,
        proposal_query,
    )


async def apply_reply_proposal(
    brief_id: str,
    session_id: str,
    proposal_id: str,
    approved_change_ids: list[str],
    expected_version: int | None = None,
) -> Brief:

    database = get_database()

    async def operation(transaction):

        brief, proposal, brief_query, proposal_query = (
            await load_merge_context(
                brief_id,
                session_id,
                proposal_id,
                transaction,
            )
        )

        if proposal.status != "pending":
            raise APIError(
                status_code=409,
                code="PROPOSAL_ALREADY_PROCESSED",
                message="This proposal is no longer pending.",
            )

        if (
            expected_version is not None
            and expected_version != brief.version
        ):
            raise version_conflict(brief)

        if proposal.base_version != brief.version:
            raise version_conflict(brief)

        # An empty approval leaves the brief unchanged.
        if not approved_change_ids:
            return brief

        try:
            merged = apply_merge(
                brief,
                proposal,
                approved_change_ids,
            )

        except InvalidInputError as exc:
            raise APIError(
                status_code=422,
                code="INVALID_CHANGE_ID",
                message=exc.message,
            ) from exc

        snapshot = AnalysisResult.model_validate(
            brief.model_dump()
        ).model_dump(mode="json")

        revision = {
            "saved_at": datetime.now(timezone.utc),
            "version": brief.version,
            "editable_brief": snapshot["editable_brief"],
            "checklist": snapshot["checklist"],
            "readiness": snapshot["readiness"],
            "analysis_snapshot": snapshot,
        }

        changes = AnalysisResult.model_validate(
            merged.model_dump()
        ).model_dump(mode="json")

        changes["version"] = brief.version + 1

        brief_query.update(
            version_query(brief.version)
        )

        updated = await database[
            "briefs"
        ].find_one_and_update(
            brief_query,
            {
                "$set": changes,
                "$push": {"revisions": revision},
            },
            return_document=ReturnDocument.AFTER,
            session=transaction,
        )

        if updated is None:
            raise version_conflict(brief)

        proposal_query["status"] = "pending"

        result = await database[
            "merge_proposals"
        ].update_one(
            proposal_query,
            {
                "$set": {
                    "status": "applied",
                    "applied_at": datetime.now(timezone.utc),
                    "applied_version": brief.version + 1,
                    "approved_change_ids": list(
                        dict.fromkeys(approved_change_ids)
                    ),
                }
            },
            session=transaction,
        )

        if result.modified_count != 1:
            raise APIError(
                status_code=409,
                code="PROPOSAL_ALREADY_PROCESSED",
                message="The proposal has already been processed.",
            )

        return _document_to_brief(updated)

    async with await database.client.start_session() as transaction:
        return await transaction.with_transaction(operation)


async def reject_reply_proposal(
    brief_id: str,
    session_id: str,
    proposal_id: str,
    expected_version: int | None = None,
) -> SavedMergeProposal:

    database = get_database()

    async def operation(transaction):

        brief, proposal, _, proposal_query = (
            await load_merge_context(
                brief_id,
                session_id,
                proposal_id,
                transaction,
            )
        )

        if (
            expected_version is not None
            and expected_version != brief.version
        ):
            raise version_conflict(brief)

        if proposal.status != "pending":
            raise APIError(
                status_code=409,
                code="PROPOSAL_ALREADY_PROCESSED",
                message="This proposal is no longer pending.",
            )

        proposal_query["status"] = "pending"

        document = await database[
            "merge_proposals"
        ].find_one_and_update(
            proposal_query,
            {
                "$set": {
                    "status": "rejected",
                    "rejected_at": datetime.now(timezone.utc),
                }
            },
            return_document=ReturnDocument.AFTER,
            session=transaction,
        )

        if document is None:
            raise APIError(
                status_code=409,
                code="PROPOSAL_ALREADY_PROCESSED",
                message="The proposal is no longer pending.",
            )

        return SavedMergeProposal.model_validate(document)

    async with await database.client.start_session() as transaction:
        return await transaction.with_transaction(operation)
