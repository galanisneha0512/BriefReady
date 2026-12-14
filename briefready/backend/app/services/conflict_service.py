"""Version-aware conflict detection and persistence."""

from datetime import datetime, timezone

from ai.conflicts import (
    detect_conflicts,
    validate_conflict_report,
)
from ai.errors import AIError
from ai.schemas import ConflictReport

from backend.app.db import get_database
from backend.app.errors import APIError
from backend.app.rate_limit import RateLimiter

from backend.app.services.analysis_service import (
    AI_ERROR_STATUS_CODES,
)
from backend.app.services.brief_repo import version_conflict
from backend.app.services.reply_service import require_brief


conflict_rate_limiter = RateLimiter(
    max_requests=5,
    window_seconds=60,
)


def get_conflicts_collection():
    return get_database()["conflict_reports"]


def conflict_key(brief_id, session_id, version):
    return f"v2:{session_id}:{brief_id}:{version}"


async def get_or_generate_conflicts(
    brief_id: str,
    session_id: str,
) -> ConflictReport:

    brief = await require_brief(brief_id, session_id)

    collection = get_conflicts_collection()

    key = conflict_key(
        brief_id,
        session_id,
        brief.version,
    )

    existing = await collection.find_one({"_id": key})

    if existing is not None:
        return ConflictReport.model_validate(
            existing["report"]
        )

    conflict_rate_limiter.check(session_id)

    try:
        report = await detect_conflicts(brief)
        validate_conflict_report(report, brief)

    except AIError as exc:
        status = AI_ERROR_STATUS_CODES.get(
            exc.code, 500
        )

        raise APIError(
            status_code=status,
            code=exc.code if status != 500 else "INTERNAL_ERROR",
            message=(
                exc.message if status != 500
                else "Unable to generate a valid conflict report."
            ),
        ) from exc

    latest = await require_brief(
        brief_id,
        session_id,
    )

    if latest.version != brief.version:
        raise version_conflict(latest)

    await collection.update_one(
        {"_id": key},
        {
            "$setOnInsert": {
                "brief_id": brief_id,
                "session_id": session_id,
                "brief_version": brief.version,
                "report": report.model_dump(mode="json"),
                "created_at": datetime.now(timezone.utc),
            }
        },
        upsert=True,
    )

    saved = await collection.find_one({"_id": key})

    if saved is None:
        raise APIError(
            status_code=500,
            code="INTERNAL_ERROR",
            message="Unable to retrieve conflict report.",
        )

    return ConflictReport.model_validate(
        saved["report"]
    )
