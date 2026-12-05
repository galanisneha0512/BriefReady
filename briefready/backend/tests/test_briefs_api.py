from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from ai.schemas import Brief, Readiness, BriefUpdate
from backend.app.main import app


client = TestClient(app, raise_server_exceptions=False)

ROUTER = "backend.app.routers.briefs"


@pytest.fixture
def headers():
    return {"X-Session-Id": str(uuid4())}


@pytest.fixture
def sample_brief():
    return Brief(
        id=str(ObjectId()),
        created_at=datetime.now(timezone.utc),
        raw_text="Need a website for my bakery",
        project_type="website",
        readiness=Readiness(
            score=20,
            risk_level="high",
            open_decisions=0,
        ),
    )


def test_brief_history(headers, sample_brief):
    with patch(
        f"{ROUTER}.list_briefs",
        new_callable=AsyncMock,
        return_value=[sample_brief],
    ) as mock_repo:
        response = client.get(
            "/api/briefs",
            headers=headers,
        )

    assert response.status_code == 200

    data = response.json()["briefs"]

    assert len(data) == 1
    assert data[0]["id"] == sample_brief.id
    assert data[0]["readiness_score"] == 20
    assert data[0]["preview"] == sample_brief.raw_text

    assert set(data[0]) == {
        "id",
        "created_at",
        "project_type",
        "readiness_score",
        "preview",
    }

    mock_repo.assert_awaited_once_with(
        headers["X-Session-Id"]
    )


def test_empty_history(headers):
    with patch(
        f"{ROUTER}.list_briefs",
        new_callable=AsyncMock,
        return_value=[],
    ):
        response = client.get(
            "/api/briefs",
            headers=headers,
        )

    assert response.status_code == 200
    assert response.json() == {"briefs": []}


def test_history_preview_truncation(headers, sample_brief):
    sample_brief.raw_text = "a" * 200

    with patch(
        f"{ROUTER}.list_briefs",
        new_callable=AsyncMock,
        return_value=[sample_brief],
    ):
        response = client.get(
            "/api/briefs",
            headers=headers,
        )

    assert response.status_code == 200

    preview = response.json()["briefs"][0]["preview"]

    assert preview == ("a" * 100) + "..."


def test_get_brief_success(headers, sample_brief):
    with patch(
        f"{ROUTER}.get_brief",
        new_callable=AsyncMock,
        return_value=sample_brief,
    ) as mock_repo:
        response = client.get(
            f"/api/briefs/{sample_brief.id}",
            headers=headers,
        )

    assert response.status_code == 200
    assert response.json()["id"] == sample_brief.id
    assert "session_id" not in response.json()

    mock_repo.assert_awaited_once_with(
        sample_brief.id,
        headers["X-Session-Id"],
    )


def test_update_brief_success(headers, sample_brief):
    payload = {"checklist": []}

    with patch(
        f"{ROUTER}.update_brief",
        new_callable=AsyncMock,
        return_value=sample_brief,
    ) as mock_repo:
        response = client.patch(
            f"/api/briefs/{sample_brief.id}",
            json=payload,
            headers=headers,
        )

    assert response.status_code == 200
    assert response.json()["id"] == sample_brief.id

    mock_repo.assert_awaited_once_with(
        sample_brief.id,
        headers["X-Session-Id"],
        BriefUpdate(checklist=[]),
    )


def test_delete_brief_success(headers, sample_brief):
    with patch(
        f"{ROUTER}.delete_brief",
        new_callable=AsyncMock,
        return_value=True,
    ) as mock_repo:
        response = client.delete(
            f"/api/briefs/{sample_brief.id}",
            headers=headers,
        )

    assert response.status_code == 204
    assert response.content == b""

    mock_repo.assert_awaited_once_with(
        sample_brief.id,
        headers["X-Session-Id"],
    )


@pytest.mark.parametrize(
    "method, repo_function, repo_result",
    [
        ("GET", "get_brief", None),
        ("PATCH", "update_brief", None),
        ("DELETE", "delete_brief", False),
    ],
)
def test_brief_not_accessible(
    headers, method, repo_function, repo_result
):
    brief_id = str(ObjectId())

    kwargs = {"headers": headers}

    if method == "PATCH":
        kwargs["json"] = {"checklist": []}

    with patch(
        f"{ROUTER}.{repo_function}",
        new_callable=AsyncMock,
        return_value=repo_result,
    ) as mock_repo:
        response = client.request(
            method,
            f"/api/briefs/{brief_id}",
            **kwargs,
        )

    assert response.status_code == 404

    assert response.json() == {
        "error": {
            "code": "NOT_FOUND",
            "message": "Brief not found.",
        }
    }

    assert mock_repo.call_args.args[:2] == (
        brief_id,
        headers["X-Session-Id"],
    )


@pytest.mark.parametrize(
    "method, path, repo_function",
    [
        ("GET", "/api/briefs", "list_briefs"),
        ("GET", "/api/briefs/123", "get_brief"),
        ("PATCH", "/api/briefs/123", "update_brief"),
        ("DELETE", "/api/briefs/123", "delete_brief"),
    ],
)
def test_missing_session(method, path, repo_function):
    kwargs = {}

    if method == "PATCH":
        kwargs["json"] = {"checklist": []}

    with patch(
        f"{ROUTER}.{repo_function}",
        new_callable=AsyncMock,
    ) as mock_repo:
        response = client.request(
            method,
            path,
            **kwargs,
        )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_SESSION"

    mock_repo.assert_not_awaited()