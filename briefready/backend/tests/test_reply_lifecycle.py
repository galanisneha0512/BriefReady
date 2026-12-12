"""Tests for reply proposal lifecycle and version protection."""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from backend.app.errors import APIError
from backend.app.services.reply_service import (
    apply_reply_proposal,
    reject_reply_proposal,
    require_brief,
)


MODULE = "backend.app.services.reply_service"

BRIEF_ID = "6b1d89d25216f5fcbb04593d"
SESSION_ID = "test-session"
PROPOSAL_ID = "test-proposal"


def make_database():
    database = MagicMock()
    transaction = MagicMock()

    async def execute(operation):
        return await operation(transaction)

    transaction.with_transaction = AsyncMock(
        side_effect=execute
    )

    context = MagicMock()
    context.__aenter__ = AsyncMock(
        return_value=transaction
    )
    context.__aexit__ = AsyncMock(return_value=False)

    database.client.start_session = AsyncMock(
        return_value=context
    )

    return database


def make_context(
    status="pending",
    version=2,
    base_version=2,
):
    brief = MagicMock()
    brief.version = version
    brief.model_dump.return_value = {"version": version}

    proposal = SimpleNamespace(
        status=status,
        base_version=base_version,
    )

    return (
        brief,
        proposal,
        {"session_id": SESSION_ID},
        {"session_id": SESSION_ID},
    )


@pytest.mark.parametrize("status", ["applied", "rejected"])
def test_processed_proposal_cannot_be_applied(status):

    async def run():
        context = make_context(status=status)

        with patch(
            MODULE + ".get_database",
            return_value=make_database(),
        ), patch(
            MODULE + ".load_merge_context",
            new=AsyncMock(return_value=context),
        ), patch(MODULE + ".apply_merge") as merge:

            with pytest.raises(APIError) as exc:
                await apply_reply_proposal(
                    BRIEF_ID,
                    SESSION_ID,
                    PROPOSAL_ID,
                    ["chg_1"],
                    2,
                )

            assert exc.value.status_code == 409
            assert exc.value.code == (
                "PROPOSAL_ALREADY_PROCESSED"
            )

            merge.assert_not_called()

    asyncio.run(run())


def test_stale_if_match_rejected():

    async def run():
        context = make_context(version=3, base_version=3)

        with patch(
            MODULE + ".get_database",
            return_value=make_database(),
        ), patch(
            MODULE + ".load_merge_context",
            new=AsyncMock(return_value=context),
        ):
            with pytest.raises(APIError) as exc:
                await apply_reply_proposal(
                    BRIEF_ID,
                    SESSION_ID,
                    PROPOSAL_ID,
                    ["chg_1"],
                    2,
                )

            assert exc.value.status_code == 409
            assert exc.value.code == "VERSION_CONFLICT"

    asyncio.run(run())


def test_stale_proposal_base_version_rejected():

    async def run():
        context = make_context(version=3, base_version=2)

        with patch(
            MODULE + ".get_database",
            return_value=make_database(),
        ), patch(
            MODULE + ".load_merge_context",
            new=AsyncMock(return_value=context),
        ):
            with pytest.raises(APIError) as exc:
                await apply_reply_proposal(
                    BRIEF_ID,
                    SESSION_ID,
                    PROPOSAL_ID,
                    ["chg_1"],
                    3,
                )

            assert exc.value.code == "VERSION_CONFLICT"

    asyncio.run(run())


def test_empty_approval_leaves_brief_unchanged():

    async def run():
        context = make_context()
        database = make_database()

        with patch(
            MODULE + ".get_database",
            return_value=database,
        ), patch(
            MODULE + ".load_merge_context",
            new=AsyncMock(return_value=context),
        ), patch(MODULE + ".apply_merge") as merge:

            result = await apply_reply_proposal(
                BRIEF_ID,
                SESSION_ID,
                PROPOSAL_ID,
                [],
                2,
            )

            assert result is context[0]
            assert result.version == 2

            merge.assert_not_called()
            database.__getitem__.assert_not_called()

    asyncio.run(run())


@pytest.mark.parametrize("status", ["applied", "rejected"])
def test_processed_proposal_cannot_be_rejected(status):

    async def run():
        context = make_context(status=status)

        with patch(
            MODULE + ".get_database",
            return_value=make_database(),
        ), patch(
            MODULE + ".load_merge_context",
            new=AsyncMock(return_value=context),
        ):
            with pytest.raises(APIError) as exc:
                await reject_reply_proposal(
                    BRIEF_ID,
                    SESSION_ID,
                    PROPOSAL_ID,
                    2,
                )

            assert exc.value.status_code == 409
            assert exc.value.code == (
                "PROPOSAL_ALREADY_PROCESSED"
            )

    asyncio.run(run())


def test_inaccessible_brief_returns_404():

    async def run():
        with patch(
            MODULE + ".get_brief",
            new=AsyncMock(return_value=None),
        ) as lookup:

            with pytest.raises(APIError) as exc:
                await require_brief(
                    BRIEF_ID,
                    "different-session",
                )

            assert exc.value.status_code == 404
            assert exc.value.code == "NOT_FOUND"

            lookup.assert_awaited_once_with(
                BRIEF_ID,
                "different-session",
            )

    asyncio.run(run())
