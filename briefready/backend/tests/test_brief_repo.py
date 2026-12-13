from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import asyncio
from backend.app.services.brief_repo import get_brief

from backend.app.services.brief_repo import list_briefs

from backend.app.services.brief_repo import delete_brief

from pymongo import ReturnDocument
from ai.schemas import BriefUpdate, BriefField
from backend.app.services.brief_repo import update_brief

import pytest
from bson import ObjectId

from ai.schemas import AnalysisResult, Brief, Readiness
from backend.app.services.brief_repo import create_brief


@pytest.fixture
def sample_analysis():
    return AnalysisResult(
        raw_text="Need a website for my bakery",
        project_type="website",
        readiness=Readiness(
            score=20,
            risk_level="high",
            open_decisions=0,
        ),
    )


@pytest.fixture
def session_id():
    return str(uuid4())


def test_create_brief(sample_analysis, session_id):
    import asyncio

    collection = MagicMock()
    collection.insert_one = AsyncMock()

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        brief = asyncio.run(
            create_brief(sample_analysis, session_id)
        )

    assert isinstance(brief, Brief)
    assert ObjectId.is_valid(brief.id)
    assert brief.raw_text == sample_analysis.raw_text
    assert brief.project_type == sample_analysis.project_type
    assert brief.readiness == sample_analysis.readiness
    assert brief.revisions == []
    assert brief.created_at.tzinfo is not None

    collection.insert_one.assert_awaited_once()

    document = collection.insert_one.call_args.args[0]

    assert document["session_id"] == session_id
    assert str(document["_id"]) == brief.id
    assert isinstance(document["created_at"], datetime)
    assert document["created_at"].tzinfo == timezone.utc
    assert "session_id" not in brief.model_dump()
def test_get_brief_owner(sample_analysis, session_id):
    collection = MagicMock()
    brief_id = ObjectId()

    document = sample_analysis.model_dump(mode="json")
    document["_id"] = brief_id
    document["session_id"] = session_id
    document["created_at"] = datetime.now(timezone.utc)
    document["revisions"] = []

    collection.find_one = AsyncMock(return_value=document)

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        result = asyncio.run(
            get_brief(str(brief_id), session_id)
        )

    assert isinstance(result, Brief)
    assert result.id == str(brief_id)
    assert result.raw_text == sample_analysis.raw_text

    collection.find_one.assert_awaited_once_with({
        "_id": brief_id,
        "session_id": session_id,
    })


def test_get_brief_not_accessible(session_id):
    collection = MagicMock()
    collection.find_one = AsyncMock(return_value=None)
    brief_id = ObjectId()

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        result = asyncio.run(
            get_brief(str(brief_id), session_id)
        )

    assert result is None

    collection.find_one.assert_awaited_once_with({
        "_id": brief_id,
        "session_id": session_id,
    })


def test_get_brief_invalid_id(session_id):
    with patch(
        "backend.app.services.brief_repo.get_briefs_collection"
    ) as mock_collection:

        result = asyncio.run(
            get_brief("invalid-id", session_id)
        )

    assert result is None
    mock_collection.assert_not_called()


def test_list_briefs(sample_analysis, session_id):
    collection = MagicMock()

    first = sample_analysis.model_dump(mode="json")
    first["_id"] = ObjectId()
    first["session_id"] = session_id
    first["created_at"] = datetime.now(timezone.utc)
    first["revisions"] = []

    second = dict(first)
    second["_id"] = ObjectId()
    second["raw_text"] = "Need a clinic website"
    second["created_at"] = datetime.now(timezone.utc)

    cursor = MagicMock()
    cursor.__aiter__.return_value = [second, first]

    collection.find.return_value.sort.return_value = cursor

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        results = asyncio.run(list_briefs(session_id))

    assert len(results) == 2
    assert all(isinstance(brief, Brief) for brief in results)
    assert results[0].id == str(second["_id"])
    assert results[1].id == str(first["_id"])

    collection.find.assert_called_once_with({
        "session_id": session_id,
    })

    collection.find.return_value.sort.assert_called_once_with(
        "created_at", -1
    )

    assert all(
        "session_id" not in brief.model_dump()
        for brief in results
    )


def test_list_briefs_empty(session_id):
    collection = MagicMock()

    cursor = MagicMock()
    cursor.__aiter__.return_value = []

    collection.find.return_value.sort.return_value = cursor

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        results = asyncio.run(list_briefs(session_id))

    assert results == []

    collection.find.assert_called_once_with({
        "session_id": session_id,
    })
def test_update_brief(sample_analysis, session_id):
    from ai.schemas import Item

    collection = MagicMock()
    brief_id = ObjectId()

    previous_field = BriefField(
        label="Budget",
        category="budget",
        value="To be confirmed",
        status="missing",
        item_id="m1",
    )

    new_field = BriefField(
        label="Budget",
        category="budget",
        value="$500",
        status="missing",
        item_id="m1",
        edited=True,
    )

    update = BriefUpdate(
        editable_brief={"budget": new_field}
    )

    original = sample_analysis.model_dump(mode="json")

    original["_id"] = brief_id
    original["session_id"] = session_id
    original["created_at"] = datetime.now(timezone.utc)

    original["missing_items"] = [
        Item(
            id="m1",
            category="budget",
            label="Budget",
            status="missing",
        ).model_dump(mode="json")
    ]

    original["readiness"] = {
        "score": 0,
        "risk_level": "high",
        "open_decisions": 1,
    }

    original["editable_brief"] = {
        "budget": previous_field.model_dump(mode="json")
    }

    original["revisions"] = []

    collection.find_one = AsyncMock(
        return_value=original
    )

    document = dict(original)
    document["version"] = 2

    document["editable_brief"] = {
        "budget": new_field.model_dump(mode="json")
    }

    document["readiness"] = {
        "score": 15,
        "risk_level": "high",
        "open_decisions": 0,
    }

    document["revisions"] = [
        {
            "saved_at": datetime.now(timezone.utc),
            "editable_brief": original["editable_brief"],
            "checklist": [],
            "readiness": original["readiness"],
            "version": 1,
        }
    ]

    collection.find_one_and_update = AsyncMock(
        return_value=document
    )

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        result = asyncio.run(
            update_brief(str(brief_id), session_id, update)
        )

    assert isinstance(result, Brief)
    assert result.version == 2
    assert result.revisions[0].version == 1
    assert result.editable_brief["budget"].value == "$500"

    assert result.readiness.score == 15
    assert result.readiness.open_decisions == 0
    assert result.readiness.risk_level == "high"

    assert len(result.revisions) == 1
    assert result.revisions[0].readiness is not None
    assert result.revisions[0].readiness.score == 0
    assert result.revisions[0].readiness.open_decisions == 1

    assert (
        result.revisions[0].editable_brief["budget"].value
        == "To be confirmed"
    )

    assert result.raw_text == sample_analysis.raw_text

    # Original audit evidence must remain unchanged.
    assert len(result.missing_items) == 1
    assert result.missing_items[0].id == "m1"
    assert result.missing_items[0].verified is False
    assert result.missing_items[0].exact_quote is None
    assert result.confirmed_items == []

    expected_query = {
        "_id": brief_id,
        "session_id": session_id,
    }

    collection.find_one.assert_awaited_once_with(
        expected_query
    )

    collection.find_one_and_update.assert_awaited_once()

    args = collection.find_one_and_update.call_args.args
    kwargs = collection.find_one_and_update.call_args.kwargs

    assert args[0] == {
        **expected_query,
        "$or": [
            {"version": 1},
            {"version": {"$exists": False}},
        ],
    }
    assert kwargs["return_document"] == ReturnDocument.AFTER

    changes = args[1][0]["$set"]

    assert changes["revisions"] == {
        "$concatArrays": [
            "$revisions",
            [
                {
                    "saved_at": "$$NOW",
                    "editable_brief": "$editable_brief",
                    "checklist": "$checklist",
                    "readiness": "$readiness",
                    "version": {"$ifNull": ["$version", 1]},
                    "analysis_snapshot": {
                        "$literal": AnalysisResult.model_validate(
                            original
                        ).model_dump(mode="json")
                    },
                }
            ]
        ]
    }

    assert changes["editable_brief"] == {
        "$literal": update.model_dump(
            mode="json",
            exclude_none=True,
        )["editable_brief"]
    }

    assert changes["readiness"] == {
        "$literal": {
            "score": 15,
            "risk_level": "high",
            "open_decisions": 0,
        }
    }

    assert changes["version"] == {
        "$add": [
            {"$ifNull": ["$version", 1]},
            1,
        ]
    }

    assert set(changes) == {
        "version",
        "revisions",
        "editable_brief",
        "readiness",
    }


def test_update_brief_not_accessible(session_id):
    collection = MagicMock()
    collection.find_one = AsyncMock(return_value=None)
    collection.find_one_and_update = AsyncMock(
        return_value=None
    )

    brief_id = ObjectId()

    update = BriefUpdate(checklist=[])

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        result = asyncio.run(
            update_brief(str(brief_id), session_id, update)
        )

    assert result is None

    collection.find_one.assert_awaited_once_with({
        "_id": brief_id,
        "session_id": session_id,
    })

    collection.find_one_and_update.assert_not_awaited()


def test_update_brief_invalid_id(session_id):
    with patch(
        "backend.app.services.brief_repo.get_briefs_collection"
    ) as mock_collection:

        result = asyncio.run(
            update_brief(
                "invalid-id",
                session_id,
                BriefUpdate(checklist=[]),
            )
        )

    assert result is None
    mock_collection.assert_not_called()


def test_empty_update_creates_no_revision(session_id):
    brief_id = str(ObjectId())
    collection = MagicMock()

    with (
        patch(
            "backend.app.services.brief_repo.get_briefs_collection",
            return_value=collection,
        ),
        patch(
            "backend.app.services.brief_repo.get_brief",
            new_callable=AsyncMock,
            return_value=None,
        ) as mock_get,
    ):
        result = asyncio.run(
            update_brief(
                brief_id,
                session_id,
                BriefUpdate(),
            )
        )

    assert result is None

    mock_get.assert_awaited_once_with(
        brief_id, session_id
    )

    collection.find_one_and_update.assert_not_called()


def test_delete_brief_success(session_id):
    collection = MagicMock()
    brief_id = ObjectId()

    collection.delete_one = AsyncMock(
        return_value=MagicMock(deleted_count=1)
    )

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        result = asyncio.run(
            delete_brief(str(brief_id), session_id)
        )

    assert result is True

    collection.delete_one.assert_awaited_once_with({
        "_id": brief_id,
        "session_id": session_id,
    })


def test_delete_brief_not_accessible(session_id):
    collection = MagicMock()
    brief_id = ObjectId()

    collection.delete_one = AsyncMock(
        return_value=MagicMock(deleted_count=0)
    )

    with patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        result = asyncio.run(
            delete_brief(str(brief_id), session_id)
        )

    assert result is False

    collection.delete_one.assert_awaited_once_with({
        "_id": brief_id,
        "session_id": session_id,
    })


def test_delete_brief_invalid_id(session_id):
    with patch(
        "backend.app.services.brief_repo.get_briefs_collection"
    ) as mock_collection:

        result = asyncio.run(
            delete_brief("invalid-id", session_id)
        )

    assert result is False
    mock_collection.assert_not_called()