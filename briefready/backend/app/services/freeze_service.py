"""Immutable scope snapshots and deterministic baseline hashes."""

import hashlib
import json
from datetime import datetime, timezone
from uuid import uuid4

from pydantic import BaseModel

from ai.schemas import AnalysisResult
from backend.app.db import get_database
from backend.app.errors import APIError
from backend.app.services.brief_repo import version_conflict
from backend.app.services.reply_service import require_brief


class FrozenBrief(BaseModel):
    freeze_id: str
    brief_id: str
    brief_version: int
    baseline_hash: str
    frozen_at: datetime
    snapshot: AnalysisResult


def get_frozen_collection():
    return get_database()["frozen_briefs"]


def compute_baseline_hash(snapshot: dict) -> str:
    canonical = json.dumps(
        snapshot,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    )

    return hashlib.sha256(
        canonical.encode("utf-8")
    ).hexdigest()


async def freeze_brief(
    brief_id: str,
    session_id: str,
    expected_version: int | None = None,
) -> FrozenBrief:

    brief = await require_brief(
        brief_id,
        session_id,
    )

    if (
        expected_version is not None
        and expected_version != brief.version
    ):
        raise version_conflict(brief)

    snapshot = AnalysisResult.model_validate(
        brief.model_dump()
    )

    snapshot_data = snapshot.model_dump(mode="json")

    baseline_hash = compute_baseline_hash(
        snapshot_data
    )

    collection = get_frozen_collection()

    key = f"{session_id}:{brief_id}:{brief.version}"

    existing = await collection.find_one({
        "_id": key
    })

    if existing is not None:
        return validate_frozen_document(existing)

    frozen = FrozenBrief(
        freeze_id=str(uuid4()),
        brief_id=brief_id,
        brief_version=brief.version,
        baseline_hash=baseline_hash,
        frozen_at=datetime.now(timezone.utc),
        snapshot=snapshot,
    )

    document = frozen.model_dump(mode="json")
    document["session_id"] = session_id

    await collection.update_one(
        {"_id": key},
        {"$setOnInsert": document},
        upsert=True,
    )

    saved = await collection.find_one({
        "_id": key
    })

    if saved is None:
        raise APIError(
            status_code=500,
            code="INTERNAL_ERROR",
            message="Unable to retrieve frozen brief.",
        )

    return validate_frozen_document(saved)


def validate_frozen_document(document) -> FrozenBrief:
    frozen = FrozenBrief.model_validate(document)

    actual_hash = compute_baseline_hash(
        document["snapshot"]
    )

    if actual_hash != frozen.baseline_hash:
        raise APIError(
            status_code=409,
            code="BASELINE_INTEGRITY_ERROR",
            message="The frozen snapshot failed integrity verification.",
        )

    return frozen
