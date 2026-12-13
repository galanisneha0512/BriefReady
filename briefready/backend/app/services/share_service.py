"""Secure, expiring, revocable access to frozen brief snapshots."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from pydantic import BaseModel, Field

from backend.app.db import get_database
from backend.app.errors import APIError
from backend.app.services.freeze_service import (
    FrozenBrief,
    get_frozen_collection,
    validate_frozen_document,
)
from backend.app.services.reply_service import require_brief
from backend.app.services.brief_repo import version_conflict


class ShareRequest(BaseModel):
    freeze_id: str
    expires_in_hours: int = Field(default=168, ge=1, le=720)


class ShareResponse(BaseModel):
    share_id: str | None = None
    token: str
    freeze_id: str
    brief_id: str
    brief_version: int
    expires_at: datetime
    share_path: str


def get_shares_collection():
    return get_database()["brief_shares"]


def hash_token(token: str) -> str:
    return hashlib.sha256(
        token.encode("utf-8")
    ).hexdigest()


async def create_share(
    brief_id: str,
    session_id: str,
    payload: ShareRequest,
    expected_version: int | None = None,
) -> ShareResponse:

    brief = await require_brief(brief_id, session_id)

    if (
        expected_version is not None
        and expected_version != brief.version
    ):
        raise version_conflict(brief)

    document = await get_frozen_collection().find_one({
        "freeze_id": payload.freeze_id,
        "brief_id": brief_id,
        "session_id": session_id,
    })

    if document is None:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Frozen brief not found.",
        )

    frozen = validate_frozen_document(document)

    token = secrets.token_urlsafe(32)

    now = datetime.now(timezone.utc)

    expires_at = now + timedelta(
        hours=payload.expires_in_hours
    )

    await get_shares_collection().insert_one({
        "_id": hash_token(token),
        "session_id": session_id,
        "brief_id": brief_id,
        "freeze_id": frozen.freeze_id,
        "brief_version": frozen.brief_version,
        "frozen_document_id": document["_id"],
        "created_at": now,
        "expires_at": expires_at,
        "revoked": False,
    })

    return ShareResponse(
        share_id=hash_token(token),
        token=token,
        freeze_id=frozen.freeze_id,
        brief_id=brief_id,
        brief_version=frozen.brief_version,
        expires_at=expires_at,
        share_path=f"/shared/{token}",
    )


async def revoke_share(
    token: str,
    session_id: str,
) -> None:

    result = await get_shares_collection().update_one(
        {
            "_id": hash_token(token),
            "session_id": session_id,
        },
        {
            "$set": {
                "revoked": True,
                "revoked_at": datetime.now(timezone.utc),
            }
        },
    )

    if result.matched_count == 0:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Share link not found.",
        )


async def get_shared_brief(token: str) -> FrozenBrief:

    share = await get_shares_collection().find_one({
        "_id": hash_token(token),
        "revoked": False,
        "expires_at": {
            "$gt": datetime.now(timezone.utc)
        },
    })

    if share is None:
        raise APIError(
            status_code=404,
            code="SHARE_UNAVAILABLE",
            message="This share link is invalid, expired or revoked.",
        )

    # A deleted working brief must not remain publicly accessible.
    try:
        await require_brief(
            share["brief_id"],
            share["session_id"],
        )
    except APIError as exc:
        if exc.status_code != 404:
            raise

        raise APIError(
            status_code=404,
            code="SHARE_UNAVAILABLE",
            message="The shared brief is unavailable.",
        ) from exc

    document = await get_frozen_collection().find_one({
        "_id": share["frozen_document_id"],
        "session_id": share["session_id"],
        "brief_id": share["brief_id"],
        "freeze_id": share["freeze_id"],
    })

    if document is None:
        raise APIError(
            status_code=404,
            code="SHARE_UNAVAILABLE",
            message="The shared brief is unavailable.",
        )

    return validate_frozen_document(document)


class ShareSummary(BaseModel):
    share_id: str
    freeze_id: str
    brief_id: str
    brief_version: int
    created_at: datetime
    expires_at: datetime


async def list_active_shares(
    brief_id: str,
    session_id: str,
) -> list[ShareSummary]:
    """List active shares belonging to the current brief owner."""

    await require_brief(brief_id, session_id)

    cursor = get_shares_collection().find({
        "brief_id": brief_id,
        "session_id": session_id,
        "revoked": False,
        "expires_at": {
            "$gt": datetime.now(timezone.utc)
        },
    }).sort("created_at", -1)

    return [
        ShareSummary(
            share_id=document["_id"],
            freeze_id=document["freeze_id"],
            brief_id=document["brief_id"],
            brief_version=document["brief_version"],
            created_at=document["created_at"],
            expires_at=document["expires_at"],
        )
        async for document in cursor
    ]


async def revoke_share_by_id(
    brief_id: str,
    share_id: str,
    session_id: str,
) -> None:
    """Revoke an owned share without needing its public token."""

    await require_brief(brief_id, session_id)

    result = await get_shares_collection().update_one(
        {
            "_id": share_id,
            "brief_id": brief_id,
            "session_id": session_id,
        },
        {
            "$set": {
                "revoked": True,
                "revoked_at": datetime.now(timezone.utc),
            }
        },
    )

    if result.matched_count == 0:
        raise APIError(
            status_code=404,
            code="NOT_FOUND",
            message="Share link not found.",
        )
