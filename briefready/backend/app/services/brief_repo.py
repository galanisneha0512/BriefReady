from datetime import datetime, timezone

from pymongo import ReturnDocument
from ai.schemas import BriefUpdate

from bson import ObjectId
from backend.app.errors import APIError

from ai.schemas import AnalysisResult, Brief
from backend.app.db import get_briefs_collection
from backend.app.services.readiness_service import (
    recalculate_readiness,
    preserve_field_metadata,
)


def _document_to_brief(document: dict) -> Brief:
    """Convert a MongoDB document into the public API model."""

    data = dict(document)

    data["id"] = str(data.pop("_id"))
    data.pop("session_id", None)

    return Brief.model_validate(data)


async def create_brief(
    analysis: AnalysisResult,
    session_id: str,
) -> Brief:
    """Save a completed AI analysis for the current session."""

    collection = get_briefs_collection()

    document = analysis.model_dump(mode="json")

    document["_id"] = ObjectId()
    document["session_id"] = session_id
    document["created_at"] = datetime.now(timezone.utc)
    document["revisions"] = []
    document["version"] = 1

    await collection.insert_one(document)

    return _document_to_brief(document)


async def get_brief(
    brief_id: str,
    session_id: str,
) -> Brief | None:
    """Retrieve a brief belonging to the current session."""

    if not ObjectId.is_valid(brief_id):
        return None

    collection = get_briefs_collection()

    document = await collection.find_one(
        {
            "_id": ObjectId(brief_id),
            "session_id": session_id,
        }
    )

    if document is None:
        return None

    return _document_to_brief(document)

async def list_briefs(session_id: str) -> list[Brief]:
    """Retrieve all briefs belonging to the current session,
    ordered from newest to oldest.
    """

    collection = get_briefs_collection()

    cursor = collection.find(
        {"session_id": session_id}
    ).sort("created_at", -1)

    return [
        _document_to_brief(document)
        async for document in cursor
    ]


def version_query(version: int) -> dict:
    """Match the expected version, including legacy documents."""

    if version == 1:
        return {
            "$or": [
                {"version": 1},
                {"version": {"$exists": False}},
            ]
        }

    return {"version": version}


def version_conflict(current: Brief) -> APIError:
    return APIError(
        status_code=409,
        code="VERSION_CONFLICT",
        message="The brief has changed. Refresh before saving.",
        details={
            "current_version": current.version,
            "current_brief": current.model_dump(mode="json"),
        },
    )


async def update_brief(
    brief_id: str,
    session_id: str,
    update: BriefUpdate,
    expected_version: int | None = None,
) -> Brief | None:
    """Update editable fields and atomically preserve the previous revision."""

    if not ObjectId.is_valid(brief_id):
        return None

    collection = get_briefs_collection()

    query = {
        "_id": ObjectId(brief_id),
        "session_id": session_id,
    }

    changes = update.model_dump(
        mode="json",
        exclude_none=True,
    )

    current = await get_brief(brief_id, session_id)

    if current is None:
        return None

    if (
        expected_version is not None
        and expected_version != current.version
    ):
        raise version_conflict(current)

    if not changes:
        return current

    # Compare-and-swap: enforce version inside MongoDB.
    query.update(version_query(current.version))

    # Recalculate readiness only when editable fields change.
    if update.editable_brief is not None:
        safe_fields = preserve_field_metadata(
            current,
            update.editable_brief,
        )

        changes["editable_brief"] = {
            key: field.model_dump(mode="json")
            for key, field in safe_fields.items()
        }

        changes["readiness"] = recalculate_readiness(
            current,
            safe_fields,
        ).model_dump(mode="json")

    revision = {
        "saved_at": "$$NOW",
        "editable_brief": "$editable_brief",
        "checklist": "$checklist",
        "readiness": "$readiness",
        "version": {"$ifNull": ["$version", 1]},
        "analysis_snapshot": {
            "$literal": AnalysisResult.model_validate(
                current.model_dump()
            ).model_dump(mode="json")
        },
    }

    update_pipeline = [
        {
            "$set": {
                "version": {
                    "$add": [
                        {"$ifNull": ["$version", 1]},
                        1,
                    ]
                },
                "revisions": {
                    "$concatArrays": [
                        "$revisions",
                        [revision],
                    ]
                },
                **{
                    key: {"$literal": value}
                    for key, value in changes.items()
                },
            }
        }
    ]

    document = await collection.find_one_and_update(
        query,
        update_pipeline,
        return_document=ReturnDocument.AFTER,
    )

    if document is None:
        latest = await get_brief(brief_id, session_id)

        if latest is None:
            return None

        raise version_conflict(latest)

    return _document_to_brief(document)

async def delete_brief(
    brief_id: str,
    session_id: str,
) -> bool:
    """Permanently delete a brief owned by the current session."""

    if not ObjectId.is_valid(brief_id):
        return False

    collection = get_briefs_collection()

    result = await collection.delete_one(
        {
            "_id": ObjectId(brief_id),
            "session_id": session_id,
        }
    )

    return result.deleted_count == 1

async def restore_brief_revision(
    brief_id: str,
    session_id: str,
    target_version: int,
    expected_version: int,
) -> Brief | None:
    """Restore a historical scope as a new working version."""

    current = await get_brief(brief_id, session_id)

    if current is None:
        return None

    if current.version != expected_version:
        raise version_conflict(current)

    target = next(
        (
            revision
            for revision in current.revisions
            if revision.version == target_version
        ),
        None,
    )

    if target is None:
        raise APIError(
            status_code=404,
            code="REVISION_NOT_FOUND",
            message="The requested revision does not exist.",
        )

    if target.analysis_snapshot is None:
        raise APIError(
            status_code=409,
            code="REVISION_SNAPSHOT_UNAVAILABLE",
            message=(
                "This older revision contains only partial data "
                "and cannot be fully restored."
            ),
        )

    # Preserve the current state before restoring.
    current_snapshot = AnalysisResult.model_validate(
        current.model_dump()
    ).model_dump(mode="json")

    revision = {
        "saved_at": datetime.now(timezone.utc),
        "version": current.version,
        "editable_brief": current_snapshot["editable_brief"],
        "checklist": current_snapshot["checklist"],
        "readiness": current_snapshot["readiness"],
        "analysis_snapshot": current_snapshot,
    }

    changes = target.analysis_snapshot.model_dump(mode="json")
    changes["version"] = current.version + 1

    query = {
        "_id": ObjectId(brief_id),
        "session_id": session_id,
        **version_query(current.version),
    }

    document = await get_briefs_collection().find_one_and_update(
        query,
        {
            "$set": changes,
            "$push": {"revisions": revision},
        },
        return_document=ReturnDocument.AFTER,
    )

    if document is None:
        latest = await get_brief(brief_id, session_id)

        if latest is None:
            return None

        raise version_conflict(latest)

    return _document_to_brief(document)
