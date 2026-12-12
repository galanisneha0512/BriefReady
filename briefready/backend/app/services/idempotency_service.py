"""Persistent request deduplication for expensive API operations."""

import hashlib
import json
from datetime import datetime, timezone
from uuid import UUID

from pymongo.errors import DuplicateKeyError

from backend.app.db import get_database
from backend.app.errors import APIError


def get_idempotency_collection():
    return get_database()["idempotency_requests"]


def fingerprint(payload: dict) -> str:
    canonical = json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )

    return hashlib.sha256(
        canonical.encode("utf-8")
    ).hexdigest()


async def execute_once(
    session_id,
    operation,
    key,
    payload,
    execute,
    response_model,
):
    # Backward compatibility for the existing frontend.
    if key is None:
        return await execute()

    try:
        key = str(UUID(key))
    except (ValueError, TypeError, AttributeError):
        raise APIError(
            status_code=422,
            code="INVALID_IDEMPOTENCY_KEY",
            message="Idempotency-Key must be a valid UUID.",
        )

    collection = get_idempotency_collection()

    request_id = fingerprint({
        "session_id": session_id,
        "operation": operation,
        "key": key,
    })

    payload_hash = fingerprint(payload)

    record = {
        "_id": request_id,
        "session_id": session_id,
        "operation": operation,
        "payload_hash": payload_hash,
        "status": "processing",
        "created_at": datetime.now(timezone.utc),
    }

    try:
        # MongoDB's unique _id prevents simultaneous ownership.
        await collection.insert_one(record)

    except DuplicateKeyError:
        existing = await collection.find_one({
            "_id": request_id
        })

        if existing is None:
            raise APIError(
                status_code=409,
                code="REQUEST_IN_PROGRESS",
                message="Please retry the request shortly.",
            )

        if existing["payload_hash"] != payload_hash:
            raise APIError(
                status_code=409,
                code="IDEMPOTENCY_KEY_REUSED",
                message="This key belongs to a different request.",
            )

        if existing["status"] == "completed":
            return response_model.model_validate(
                existing["response"]
            )

        if existing["status"] == "failed":
            raise APIError(
                status_code=409,
                code="REQUEST_FAILED",
                message=(
                    "The previous request failed. "
                    "Check its outcome before starting another."
                ),
            )

        raise APIError(
            status_code=409,
            code="REQUEST_IN_PROGRESS",
            message="This request is already being processed.",
        )

    try:
        result = await execute()

        await collection.update_one(
            {"_id": request_id, "status": "processing"},
            {
                "$set": {
                    "status": "completed",
                    "response": result.model_dump(mode="json"),
                    "completed_at": datetime.now(timezone.utc),
                }
            },
        )

        return result

    except Exception:
        await collection.update_one(
            {"_id": request_id, "status": "processing"},
            {
                "$set": {
                    "status": "failed",
                    "failed_at": datetime.now(timezone.utc),
                }
            },
        )
        raise
