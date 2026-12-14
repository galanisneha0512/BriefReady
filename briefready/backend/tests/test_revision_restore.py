"""Regression tests for full revision restoration."""

import asyncio
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest
from bson import ObjectId

from ai.schemas import AnalysisResult, Brief, Readiness
from backend.app.errors import APIError
from backend.app.services.brief_repo import restore_brief_revision


@pytest.fixture
def historical():
    return AnalysisResult(
        raw_text="Need a bakery website",
        project_type="website",
        readiness=Readiness(
            score=20,
            risk_level="high",
            open_decisions=3,
        ),
    ).model_dump(mode="json")


@pytest.fixture
def current(historical):
    return Brief.model_validate({
        **historical,
        "id": str(ObjectId()),
        "created_at": datetime.now(timezone.utc),
        "version": 2,
        "readiness": {
            "score": 40,
            "risk_level": "high",
            "open_decisions": 1,
        },
        "revisions": [{
            "saved_at": datetime.now(timezone.utc),
            "version": 1,
            "editable_brief": historical["editable_brief"],
            "checklist": historical["checklist"],
            "readiness": historical["readiness"],
            "analysis_snapshot": historical,
        }],
    })


def test_restore_creates_new_version(current, historical):
    session_id = str(uuid4())
    collection = AsyncMock()

    document = current.model_dump(mode="json")
    document.pop("id")
    document.update(historical)
    document["_id"] = ObjectId(current.id)
    document["version"] = 3

    collection.find_one_and_update.return_value = document

    with patch(
        "backend.app.services.brief_repo.get_brief",
        new=AsyncMock(return_value=current),
    ), patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        result = asyncio.run(
            restore_brief_revision(
                current.id, session_id, 1, 2
            )
        )

    assert result.version == 3
    assert result.readiness.score == 20

    query, update = (
        collection.find_one_and_update.call_args.args
    )

    assert query["session_id"] == session_id
    assert query["version"] == 2
    assert update["$set"]["version"] == 3

    restored = AnalysisResult.model_validate(
        update["$set"]
    ).model_dump(mode="json")

    assert restored == historical

    saved_revision = update["$push"]["revisions"]
    assert saved_revision["version"] == 2
    assert saved_revision["analysis_snapshot"]["readiness"]["score"] == 40


@pytest.mark.parametrize(
    "target,expected,status,code",
    [
        (1, 1, 409, "VERSION_CONFLICT"),
        (99, 2, 404, "REVISION_NOT_FOUND"),
    ],
)
def test_restore_invalid_request(
    current, target, expected, status, code
):
    with patch(
        "backend.app.services.brief_repo.get_brief",
        new=AsyncMock(return_value=current),
    ), patch(
        "backend.app.services.brief_repo.get_briefs_collection"
    ) as collection:
        with pytest.raises(APIError) as exc:
            asyncio.run(
                restore_brief_revision(
                    current.id, str(uuid4()), target, expected
                )
            )

    assert exc.value.status_code == status
    assert exc.value.code == code
    collection.assert_not_called()


def test_restore_legacy_revision(current):
    current.revisions[0].analysis_snapshot = None

    with patch(
        "backend.app.services.brief_repo.get_brief",
        new=AsyncMock(return_value=current),
    ), patch(
        "backend.app.services.brief_repo.get_briefs_collection"
    ) as collection:
        with pytest.raises(APIError) as exc:
            asyncio.run(
                restore_brief_revision(
                    current.id, str(uuid4()), 1, 2
                )
            )

    assert exc.value.status_code == 409
    assert exc.value.code == "REVISION_SNAPSHOT_UNAVAILABLE"
    collection.assert_not_called()


def test_restore_session_isolation(current):
    other_session = str(uuid4())

    with patch(
        "backend.app.services.brief_repo.get_brief",
        new=AsyncMock(return_value=None),
    ) as lookup, patch(
        "backend.app.services.brief_repo.get_briefs_collection"
    ) as collection:
        result = asyncio.run(
            restore_brief_revision(
                current.id, other_session, 1, 2
            )
        )

    assert result is None
    lookup.assert_awaited_once_with(
        current.id, other_session
    )
    collection.assert_not_called()


@pytest.mark.parametrize("restore_superseded", [True, False])
def test_restore_preserves_supersession_state(
    current, historical, restore_superseded
):
    from ai.schemas import Item, MessageSource
    from ai.conflicts import detect_rule_conflicts

    raw = "Budget is Rs 25,000."
    reply = "Budget is Rs 40,000."

    old_item = Item(
        id="c1",
        category="budget",
        label="Budget",
        status="confirmed",
        exact_quote=raw,
        start=0,
        end=len(raw),
        verified=True,
    )

    new_item = old_item.model_copy(update={
        "exact_quote": reply,
        "start": 0,
        "end": len(reply),
        "source_id": "reply_1",
    })

    corrected = AnalysisResult(
        raw_text=raw,
        project_type="website",
        readiness=Readiness(
            score=40,
            risk_level="high",
            open_decisions=1,
        ),
        confirmed_items=[new_item],
        messages=[
            MessageSource(id="reply_1", raw_text=reply)
        ],
        superseded_items=[old_item],
    )

    original = corrected.model_copy(update={
        "confirmed_items": [old_item],
        "messages": [],
        "superseded_items": [],
    })

    target = corrected if restore_superseded else original
    previous = original if restore_superseded else corrected

    current = Brief.model_validate({
        **previous.model_dump(mode="json"),
        "id": current.id,
        "created_at": current.created_at,
        "version": 2,
        "revisions": [{
            "saved_at": datetime.now(timezone.utc),
            "version": 1,
            "editable_brief": target.editable_brief,
            "checklist": target.checklist,
            "readiness": target.readiness,
            "analysis_snapshot": target,
        }],
    })

    collection = AsyncMock()

    async def simulate_update(query, update, **kwargs):
        document = current.model_dump(mode="json")
        document.pop("id")
        document.update(update["$set"])
        document["_id"] = ObjectId(current.id)
        document["revisions"].append(
            update["$push"]["revisions"]
        )
        return document

    collection.find_one_and_update.side_effect = simulate_update

    with patch(
        "backend.app.services.brief_repo.get_brief",
        new=AsyncMock(return_value=current),
    ), patch(
        "backend.app.services.brief_repo.get_briefs_collection",
        return_value=collection,
    ):
        result = asyncio.run(
            restore_brief_revision(
                current.id, str(uuid4()), 1, 2
            )
        )

    assert result.version == 3
    assert result.superseded_items == target.superseded_items
    assert result.confirmed_items == target.confirmed_items
    assert result.messages == target.messages

    query, update = collection.find_one_and_update.call_args.args

    restored = AnalysisResult.model_validate(update["$set"])
    assert restored == target

    saved = AnalysisResult.model_validate(
        update["$push"]["revisions"]["analysis_snapshot"]
    )
    assert saved == previous

    assert detect_rule_conflicts(result) == []


def test_legacy_analysis_without_supersession_field(historical):
    document = dict(historical)
    document.pop("superseded_items", None)

    restored = AnalysisResult.model_validate(document)

    assert restored.superseded_items == []


def test_superseded_evidence_serialization_roundtrip(historical):
    from ai.schemas import Item

    raw = "Budget is Rs 25,000."

    analysis = AnalysisResult.model_validate({
        **historical,
        "raw_text": raw,
        "superseded_items": [
            Item(
                id="c1",
                category="budget",
                label="Budget",
                status="confirmed",
                exact_quote=raw,
                start=0,
                end=len(raw),
                verified=True,
            ).model_dump(mode="json")
        ],
    })

    serialized = analysis.model_dump(mode="json")
    restored = AnalysisResult.model_validate(serialized)

    assert restored.superseded_items == analysis.superseded_items

    evidence = restored.superseded_items[0]

    assert restored.raw_text[evidence.start:evidence.end] == (
        evidence.exact_quote
    )
