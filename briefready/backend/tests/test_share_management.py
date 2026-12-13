"""Tests for durable owner-side share management."""

import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from backend.app.errors import APIError
from backend.app.services.share_service import (
    list_active_shares,
    revoke_share_by_id,
)

SERVICE = "backend.app.services.share_service"


def test_list_active_shares():
    now = datetime.now(timezone.utc)

    document = {
        "_id": "hashed-share-id",
        "brief_id": "brief-1",
        "session_id": "owner-session",
        "freeze_id": "freeze-1",
        "brief_version": 2,
        "created_at": now,
        "expires_at": now + timedelta(hours=24),
        "revoked": False,
    }

    async def records():
        yield document

    collection = MagicMock()
    collection.find.return_value.sort.return_value = records()

    with patch(
        f"{SERVICE}.require_brief",
        new=AsyncMock(),
    ) as ownership, patch(
        f"{SERVICE}.get_shares_collection",
        return_value=collection,
    ):
        result = asyncio.run(
            list_active_shares("brief-1", "owner-session")
        )

    ownership.assert_awaited_once_with(
        "brief-1", "owner-session"
    )

    query = collection.find.call_args.args[0]

    assert query["session_id"] == "owner-session"
    assert query["brief_id"] == "brief-1"
    assert query["revoked"] is False
    assert "$gt" in query["expires_at"]

    assert len(result) == 1
    assert result[0].share_id == "hashed-share-id"
    assert "token" not in result[0].model_dump()
    assert "session_id" not in result[0].model_dump()
    assert "share_path" not in result[0].model_dump()


def test_revoke_share_by_id():
    collection = MagicMock()
    collection.update_one = AsyncMock(
        return_value=MagicMock(matched_count=1)
    )

    with patch(
        f"{SERVICE}.require_brief",
        new=AsyncMock(),
    ), patch(
        f"{SERVICE}.get_shares_collection",
        return_value=collection,
    ):
        asyncio.run(
            revoke_share_by_id(
                "brief-1", "hash-1", "owner-session"
            )
        )

    query, update = collection.update_one.call_args.args

    assert query == {
        "_id": "hash-1",
        "brief_id": "brief-1",
        "session_id": "owner-session",
    }

    assert update["$set"]["revoked"] is True


def test_revoke_nonexistent_or_unowned_share():
    collection = MagicMock()
    collection.update_one = AsyncMock(
        return_value=MagicMock(matched_count=0)
    )

    with patch(
        f"{SERVICE}.require_brief",
        new=AsyncMock(),
    ), patch(
        f"{SERVICE}.get_shares_collection",
        return_value=collection,
    ):
        with pytest.raises(APIError) as exc:
            asyncio.run(
                revoke_share_by_id(
                    "brief-1", "unknown-hash", "owner-session"
                )
            )

    assert exc.value.status_code == 404


@pytest.mark.parametrize("operation", ["list", "revoke"])
def test_share_management_requires_ownership(operation):
    with patch(
        f"{SERVICE}.require_brief",
        new=AsyncMock(
            side_effect=APIError(
                status_code=404,
                code="NOT_FOUND",
                message="Brief not found.",
            )
        ),
    ), patch(
        f"{SERVICE}.get_shares_collection"
    ) as collection:
        with pytest.raises(APIError) as exc:
            if operation == "list":
                asyncio.run(
                    list_active_shares("brief-1", "other-session")
                )
            else:
                asyncio.run(
                    revoke_share_by_id(
                        "brief-1", "hash-1", "other-session"
                    )
                )

    assert exc.value.status_code == 404
    collection.assert_not_called()
