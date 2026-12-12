"""Tests for optimistic concurrency and legacy version support."""

import asyncio
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pytest
from bson import ObjectId

from ai.schemas import AnalysisResult, BriefUpdate
from backend.app.errors import APIError
from backend.app.services.brief_repo import (
    update_brief,
    version_query,
)


def make_document(version=1):
    analysis = AnalysisResult(
        raw_text="Need a website for my bakery",
        project_type="website",
        readiness={
            "score": 0,
            "risk_level": "high",
            "open_decisions": 0,
        },
    )

    document = analysis.model_dump(mode="json")

    document.update({
        "_id": ObjectId(),
        "session_id": str(uuid4()),
        "created_at": datetime.now(timezone.utc),
        "revisions": [],
    })

    if version is not None:
        document["version"] = version

    return document


def run_update(collection, document, version, update=None):
    if update is None:
        update = BriefUpdate(checklist=[])

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        return asyncio.run(
            update_brief(
                str(document["_id"]),
                document["session_id"],
                update,
                expected_version=version,
            )
        )


def test_correct_version():
    document = make_document(version=3)

    updated = dict(document)
    updated["version"] = 4

    collection = MagicMock()
    collection.find_one = AsyncMock(return_value=document)
    collection.find_one_and_update = AsyncMock(
        return_value=updated
    )

    result = run_update(collection, document, 3)

    assert result.version == 4

    query = collection.find_one_and_update.call_args.args[0]

    assert query["_id"] == document["_id"]
    assert query["session_id"] == document["session_id"]
    assert query["version"] == 3


def test_stale_version_rejected():
    document = make_document(version=3)

    collection = MagicMock()
    collection.find_one = AsyncMock(return_value=document)
    collection.find_one_and_update = AsyncMock()

    with pytest.raises(APIError) as exc:
        run_update(collection, document, 2)

    assert exc.value.status_code == 409
    assert exc.value.code == "VERSION_CONFLICT"
    assert exc.value.details["current_version"] == 3

    collection.find_one_and_update.assert_not_awaited()


def test_concurrent_update_rejected():
    document = make_document(version=3)

    latest = dict(document)
    latest["version"] = 4

    collection = MagicMock()

    collection.find_one = AsyncMock(
        side_effect=[document, latest]
    )

    # Another request won the atomic update.
    collection.find_one_and_update = AsyncMock(
        return_value=None
    )

    with pytest.raises(APIError) as exc:
        run_update(collection, document, 3)

    assert exc.value.status_code == 409
    assert exc.value.code == "VERSION_CONFLICT"
    assert exc.value.details["current_version"] == 4

    collection.find_one_and_update.assert_awaited_once()


def test_legacy_document_version():
    document = make_document(version=None)

    updated = dict(document)
    updated["version"] = 2

    collection = MagicMock()
    collection.find_one = AsyncMock(return_value=document)
    collection.find_one_and_update = AsyncMock(
        return_value=updated
    )

    result = run_update(collection, document, 1)

    assert result.version == 2

    query = collection.find_one_and_update.call_args.args[0]

    assert query["$or"] == [
        {"version": 1},
        {"version": {"$exists": False}},
    ]


def test_deleted_during_update():
    document = make_document(version=3)

    collection = MagicMock()
    collection.find_one = AsyncMock(
        side_effect=[document, None]
    )
    collection.find_one_and_update = AsyncMock(
        return_value=None
    )

    result = run_update(collection, document, 3)

    assert result is None


def test_empty_update_does_not_increment():
    document = make_document(version=3)

    collection = MagicMock()
    collection.find_one = AsyncMock(return_value=document)
    collection.find_one_and_update = AsyncMock()

    result = run_update(
        collection,
        document,
        3,
        BriefUpdate(),
    )

    assert result.version == 3
    collection.find_one_and_update.assert_not_awaited()


def test_version_query_current_document():
    assert version_query(5) == {"version": 5}


def test_version_query_legacy_document():
    assert version_query(1) == {
        "$or": [
            {"version": 1},
            {"version": {"$exists": False}},
        ]
    }
