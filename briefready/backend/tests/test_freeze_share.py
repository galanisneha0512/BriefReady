import asyncio
"""Tests for frozen scope integrity and secure sharing."""

import re
import secrets
from unittest.mock import AsyncMock, patch

import pytest
from pydantic import ValidationError

from backend.app.errors import APIError
from backend.app.services.freeze_service import (
    compute_baseline_hash,
)
from backend.app.services.share_service import (
    ShareRequest,
    hash_token,
    get_shared_brief,
    revoke_share,
)


def test_baseline_hash_length():
    result = compute_baseline_hash({"budget": 25000})
    assert re.fullmatch(r"[a-f0-9]{64}", result)


def test_baseline_hash_deterministic():
    snapshot = {"budget": 25000, "version": 2}
    assert compute_baseline_hash(snapshot) == (
        compute_baseline_hash(snapshot)
    )


def test_baseline_hash_key_order_independent():
    first = {"budget": 25000, "design": "modern"}
    second = {"design": "modern", "budget": 25000}

    assert compute_baseline_hash(first) == (
        compute_baseline_hash(second)
    )


def test_baseline_hash_detects_modified_budget():
    original = {"budget": 25000}
    modified = {"budget": 50000}

    assert compute_baseline_hash(original) != (
        compute_baseline_hash(modified)
    )


def test_baseline_hash_detects_nested_changes():
    original = {"readiness": {"score": 38}}
    modified = {"readiness": {"score": 42}}

    assert compute_baseline_hash(original) != (
        compute_baseline_hash(modified)
    )


def test_baseline_hash_supports_unicode():
    snapshot = {"budget": "₹25,000"}
    result = compute_baseline_hash(snapshot)

    assert len(result) == 64


def test_share_token_hash_length():
    assert len(hash_token("test-token")) == 64


def test_share_token_hash_deterministic():
    assert hash_token("token-a") == hash_token("token-a")


def test_different_tokens_have_different_hashes():
    assert hash_token("token-a") != hash_token("token-b")


def test_token_hash_does_not_expose_raw_token():
    token = secrets.token_urlsafe(32)
    assert token not in hash_token(token)


def test_default_share_expiry():
    request = ShareRequest(freeze_id="test-freeze")
    assert request.expires_in_hours == 168


def test_minimum_share_expiry():
    request = ShareRequest(
        freeze_id="test-freeze",
        expires_in_hours=1,
    )
    assert request.expires_in_hours == 1


def test_maximum_share_expiry():
    request = ShareRequest(
        freeze_id="test-freeze",
        expires_in_hours=720,
    )
    assert request.expires_in_hours == 720


@pytest.mark.parametrize("hours", [0, -1, 721])
def test_invalid_share_expiry(hours):
    with pytest.raises(ValidationError):
        ShareRequest(
            freeze_id="test-freeze",
            expires_in_hours=hours,
        )


def test_unavailable_share_rejected():
    async def run():
        collection = AsyncMock()
        collection.find_one.return_value = None

        with patch(
            "backend.app.services.share_service.get_shares_collection",
            return_value=collection,
        ):
            with pytest.raises(APIError):
                await get_shared_brief("invalid-token")

    asyncio.run(run())


def test_public_lookup_enforces_expiry_and_revocation():
    async def run():
        collection = AsyncMock()
        collection.find_one.return_value = None

        with patch(
            "backend.app.services.share_service.get_shares_collection",
            return_value=collection,
        ):
            with pytest.raises(APIError):
                await get_shared_brief("test-token")

        query = collection.find_one.call_args.args[0]

        assert query["_id"] == hash_token("test-token")
        assert query["revoked"] is False
        assert "$gt" in query["expires_at"]

    asyncio.run(run())


def test_revoke_requires_correct_session():
    async def run():
        collection = AsyncMock()
        collection.update_one.return_value.matched_count = 0

        with patch(
            "backend.app.services.share_service.get_shares_collection",
            return_value=collection,
        ):
            with pytest.raises(APIError):
                await revoke_share("test-token", "wrong-session")

        query = collection.update_one.call_args.args[0]

        assert query["session_id"] == "wrong-session"
        assert query["_id"] == hash_token("test-token")

    asyncio.run(run())


def test_successful_share_revocation():
    async def run():
        collection = AsyncMock()
        collection.update_one.return_value.matched_count = 1

        with patch(
            "backend.app.services.share_service.get_shares_collection",
            return_value=collection,
        ):
            await revoke_share("test-token", "owner-session")

        query, update = collection.update_one.call_args.args

        assert query["session_id"] == "owner-session"
        assert update["$set"]["revoked"] is True
        assert "revoked_at" in update["$set"]

    asyncio.run(run())


def test_deleted_brief_share_is_unavailable():

    async def run():
        collection = AsyncMock()

        collection.find_one.return_value = {
            "brief_id": "deleted-brief",
            "session_id": "owner-session",
            "freeze_id": "test-freeze",
            "frozen_document_id": "frozen-document",
        }

        with patch(
            "backend.app.services.share_service.get_shares_collection",
            return_value=collection,
        ), patch(
            "backend.app.services.share_service.require_brief",
            new=AsyncMock(
                side_effect=APIError(
                    status_code=404,
                    code="NOT_FOUND",
                    message="Brief not found.",
                )
            ),
        ) as lookup, patch(
            "backend.app.services.share_service.get_frozen_collection"
        ) as frozen:

            with pytest.raises(APIError) as exc:
                await get_shared_brief("valid-test-token")

            assert exc.value.status_code == 404
            assert exc.value.code == "SHARE_UNAVAILABLE"

            lookup.assert_awaited_once_with(
                "deleted-brief",
                "owner-session",
            )

            frozen.assert_not_called()

    asyncio.run(run())
