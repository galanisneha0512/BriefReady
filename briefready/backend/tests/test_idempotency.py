"""Tests for persistent request deduplication."""

import asyncio
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

import pytest
from pydantic import BaseModel
from pymongo.errors import DuplicateKeyError

from backend.app.errors import APIError
from backend.app.services.idempotency_service import (
    execute_once,
    fingerprint,
)


class SampleResponse(BaseModel):
    id: str


def make_collection():
    collection = MagicMock()
    collection.insert_one = AsyncMock()
    collection.find_one = AsyncMock()
    collection.update_one = AsyncMock()
    return collection


def run_request(collection, execute, key, payload=None,
                session_id="session-1", operation="analyze"):

    if payload is None:
        payload = {"raw_text": "Need a website"}

    with patch(
        "backend.app.services.idempotency_service.get_idempotency_collection",
        return_value=collection,
    ):
        return asyncio.run(
            execute_once(
                session_id=session_id,
                operation=operation,
                key=key,
                payload=payload,
                execute=execute,
                response_model=SampleResponse,
            )
        )


def test_first_request():
    collection = make_collection()
    execute = AsyncMock(
        return_value=SampleResponse(id="brief-1")
    )

    result = run_request(
        collection, execute, str(uuid4())
    )

    assert result.id == "brief-1"
    execute.assert_awaited_once()
    collection.insert_one.assert_awaited_once()
    collection.update_one.assert_awaited_once()

    update = collection.update_one.call_args.args[1]
    assert update["$set"]["status"] == "completed"
    assert update["$set"]["response"] == {
        "id": "brief-1"
    }


def test_completed_request_replayed():
    collection = make_collection()

    collection.insert_one.side_effect = DuplicateKeyError(
        "Duplicate request"
    )

    collection.find_one.return_value = {
        "payload_hash": fingerprint({
            "raw_text": "Need a website"
        }),
        "status": "completed",
        "response": {"id": "brief-1"},
    }

    execute = AsyncMock()

    result = run_request(
        collection, execute, str(uuid4())
    )

    assert result.id == "brief-1"
    execute.assert_not_awaited()


def test_request_in_progress():
    collection = make_collection()
    collection.insert_one.side_effect = DuplicateKeyError(
        "Duplicate request"
    )

    collection.find_one.return_value = {
        "payload_hash": fingerprint({
            "raw_text": "Need a website"
        }),
        "status": "processing",
    }

    execute = AsyncMock()

    with pytest.raises(APIError) as exc:
        run_request(collection, execute, str(uuid4()))

    assert exc.value.status_code == 409
    assert exc.value.code == "REQUEST_IN_PROGRESS"
    execute.assert_not_awaited()


def test_same_key_different_payload():
    collection = make_collection()
    collection.insert_one.side_effect = DuplicateKeyError(
        "Duplicate request"
    )

    collection.find_one.return_value = {
        "payload_hash": fingerprint({
            "raw_text": "Need a mobile app"
        }),
        "status": "completed",
    }

    execute = AsyncMock()

    with pytest.raises(APIError) as exc:
        run_request(collection, execute, str(uuid4()))

    assert exc.value.status_code == 409
    assert exc.value.code == "IDEMPOTENCY_KEY_REUSED"
    execute.assert_not_awaited()


def test_invalid_uuid():
    collection = make_collection()
    execute = AsyncMock()

    with pytest.raises(APIError) as exc:
        run_request(collection, execute, "invalid-key")

    assert exc.value.status_code == 422
    assert exc.value.code == "INVALID_IDEMPOTENCY_KEY"

    execute.assert_not_awaited()
    collection.insert_one.assert_not_awaited()


def test_without_idempotency_key():
    collection = make_collection()

    execute = AsyncMock(
        return_value=SampleResponse(id="brief-1")
    )

    result = run_request(collection, execute, None)

    assert result.id == "brief-1"
    execute.assert_awaited_once()
    collection.insert_one.assert_not_awaited()


def test_failed_operation_recorded():
    collection = make_collection()

    execute = AsyncMock(
        side_effect=RuntimeError("Gemini unavailable")
    )

    with pytest.raises(RuntimeError):
        run_request(collection, execute, str(uuid4()))

    update = collection.update_one.call_args.args[1]

    assert update["$set"]["status"] == "failed"


def test_failed_request_not_reexecuted():
    collection = make_collection()
    collection.insert_one.side_effect = DuplicateKeyError(
        "Duplicate request"
    )

    collection.find_one.return_value = {
        "payload_hash": fingerprint({
            "raw_text": "Need a website"
        }),
        "status": "failed",
    }

    execute = AsyncMock()

    with pytest.raises(APIError) as exc:
        run_request(collection, execute, str(uuid4()))

    assert exc.value.status_code == 409
    assert exc.value.code == "REQUEST_FAILED"
    execute.assert_not_awaited()


def test_session_isolation():
    collection = make_collection()
    key = str(uuid4())

    execute = AsyncMock(
        return_value=SampleResponse(id="brief-1")
    )

    run_request(
        collection, execute, key,
        session_id="session-1"
    )

    run_request(
        collection, execute, key,
        session_id="session-2"
    )

    records = collection.insert_one.call_args_list

    assert records[0].args[0]["_id"] != records[1].args[0]["_id"]


def test_operation_isolation():
    collection = make_collection()
    key = str(uuid4())

    execute = AsyncMock(
        return_value=SampleResponse(id="brief-1")
    )

    run_request(
        collection, execute, key,
        operation="analyze"
    )

    run_request(
        collection, execute, key,
        operation="reply:brief-1"
    )

    records = collection.insert_one.call_args_list

    assert records[0].args[0]["_id"] != records[1].args[0]["_id"]


def test_fingerprint_deterministic():
    assert fingerprint({
        "a": 1, "b": 2
    }) == fingerprint({
        "b": 2, "a": 1
    })


def test_fingerprint_different_payload():
    assert fingerprint({
        "text": "website"
    }) != fingerprint({
        "text": "mobile app"
    })
