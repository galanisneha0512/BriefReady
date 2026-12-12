"""Version-aware milestone plan generation and persistence."""

from datetime import datetime, timezone

from ai.errors import AIError
from ai.planner import generate_plan, validate_plan
from ai.schemas import ProjectPlan

from backend.app.db import get_database
from backend.app.errors import APIError
from backend.app.rate_limit import RateLimiter

from backend.app.services.analysis_service import (
    AI_ERROR_STATUS_CODES,
)
from backend.app.services.brief_repo import version_conflict
from backend.app.services.reply_service import require_brief


plan_rate_limiter = RateLimiter(
    max_requests=5,
    window_seconds=60,
)


def get_plans_collection():
    return get_database()["project_plans"]


def plan_key(brief_id, session_id, version):
    return f"{session_id}:{brief_id}:{version}"


async def generate_and_save_plan(
    brief_id: str,
    session_id: str,
    expected_version: int | None = None,
) -> ProjectPlan:

    brief = await require_brief(brief_id, session_id)

    if (
        expected_version is not None
        and expected_version != brief.version
    ):
        raise version_conflict(brief)

    collection = get_plans_collection()

    key = plan_key(
        brief_id,
        session_id,
        brief.version,
    )

    existing = await collection.find_one({"_id": key})

    if existing is not None:
        return ProjectPlan.model_validate(existing["plan"])

    plan_rate_limiter.check(session_id)

    try:
        plan = await generate_plan(brief)
        validate_plan(plan, brief)

    except AIError as exc:
        status = AI_ERROR_STATUS_CODES.get(exc.code, 500)

        raise APIError(
            status_code=status,
            code=exc.code if status != 500 else "INTERNAL_ERROR",
            message=(
                exc.message if status != 500
                else "Unable to generate a valid project plan."
            ),
        ) from exc

    # Reject generation results if the brief changed.
    latest = await require_brief(brief_id, session_id)

    if latest.version != brief.version:
        raise version_conflict(latest)

    await collection.update_one(
        {"_id": key},
        {
            "$setOnInsert": {
                "brief_id": brief_id,
                "session_id": session_id,
                "brief_version": brief.version,
                "plan": plan.model_dump(mode="json"),
                "created_at": datetime.now(timezone.utc),
            }
        },
        upsert=True,
    )

    # Return the persisted result, including if another
    # concurrent generation saved the plan first.
    saved = await collection.find_one({"_id": key})

    if saved is None:
        raise APIError(
            status_code=500,
            code="INTERNAL_ERROR",
            message="Unable to retrieve the saved plan.",
        )

    return ProjectPlan.model_validate(saved["plan"])


async def get_saved_plan(
    brief_id: str,
    session_id: str,
) -> ProjectPlan:

    brief = await require_brief(brief_id, session_id)

    key = plan_key(
        brief_id,
        session_id,
        brief.version,
    )

    document = await get_plans_collection().find_one(
        {"_id": key}
    )

    if document is None:
        raise APIError(
            status_code=404,
            code="PLAN_NOT_FOUND",
            message="Generate a plan for the current brief version.",
        )

    return ProjectPlan.model_validate(document["plan"])
