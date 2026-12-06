from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest

from fastapi.testclient import TestClient
from bson import ObjectId

from ai.schemas import AnalysisResult, Brief, Readiness
from backend.app.main import app
from backend.app.errors import APIError


client = TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def headers():
    return {"X-Session-Id": str(uuid4())}


@pytest.fixture
def payload():
    return {
        "raw_text": "Need a website for my bakery",
        "project_type": "website",
    }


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
def sample_brief(sample_analysis):
    return Brief(
        **sample_analysis.model_dump(),
        id=str(ObjectId()),
        created_at=datetime.now(timezone.utc),
        revisions=[],
    )


def test_analyze_success(
    headers, payload, sample_analysis, sample_brief
):
    with (
        patch(
            "backend.app.services.analysis_service.run_ai_pipeline",
            new_callable=AsyncMock,
            return_value=sample_analysis,
        ) as mock_ai,
        patch(
            "backend.app.services.analysis_service.create_brief",
            new_callable=AsyncMock,
            return_value=sample_brief,
        ) as mock_save,
    ):
        response = client.post(
            "/api/analyze",
            json=payload,
            headers=headers,
        )

    assert response.status_code == 200

    data = response.json()

    assert data["id"] == sample_brief.id
    assert data["raw_text"] == payload["raw_text"]
    assert data["project_type"] == "website"
    assert data["readiness"]["score"] == 20
    assert data["revisions"] == []
    assert "session_id" not in data

    mock_ai.assert_awaited_once()

    mock_save.assert_awaited_once_with(
        sample_analysis,
        headers["X-Session-Id"],
    )


@pytest.mark.parametrize(
    "payload, expected_code",
    [
        ({"raw_text": ""}, "EMPTY_INPUT"),
        ({"raw_text": "   "}, "EMPTY_INPUT"),
        ({"raw_text": "a" * 5001}, "INPUT_TOO_LONG"),
        (
            {
                "raw_text": "Need a website",
                "project_type": "invalid",
            },
            "INVALID_PROJECT_TYPE",
        ),
    ],
)
def test_analyze_invalid_input(
    headers, payload, expected_code
):
    with patch(
        "backend.app.routers.analyze.analyze_and_save",
        new_callable=AsyncMock,
    ) as mock_analysis:
        response = client.post(
            "/api/analyze",
            json=payload,
            headers=headers,
        )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == expected_code
    mock_analysis.assert_not_awaited()


def test_analyze_missing_session(payload):
    response = client.post(
        "/api/analyze",
        json=payload,
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INVALID_SESSION"


@pytest.mark.parametrize(
    "status_code, error_code",
    [
        (502, "AI_BAD_RESPONSE"),
        (503, "AI_UNAVAILABLE"),
    ],
)
def test_analyze_ai_failure(
    headers, payload, status_code, error_code
):
    with (
        patch(
            "backend.app.services.analysis_service.run_ai_pipeline",
            new_callable=AsyncMock,
            side_effect=APIError(
                status_code=status_code,
                code=error_code,
                message="AI analysis failed.",
            ),
        ),
        patch(
            "backend.app.services.analysis_service.create_brief",
            new_callable=AsyncMock,
        ) as mock_save,
    ):
        response = client.post(
            "/api/analyze",
            json=payload,
            headers=headers,
        )

    assert response.status_code == status_code
    assert response.json()["error"]["code"] == error_code

    mock_save.assert_not_awaited()


def test_analyze_rate_limit(
    headers, payload, sample_brief
):
    with patch(
        "backend.app.routers.analyze.analyze_and_save",
        new_callable=AsyncMock,
        return_value=sample_brief,
    ) as mock_analysis:

        for _ in range(5):
            response = client.post(
                "/api/analyze",
                json=payload,
                headers=headers,
            )

            assert response.status_code == 200

        response = client.post(
            "/api/analyze",
            json=payload,
            headers=headers,
        )

        assert response.status_code == 429
        assert response.json()["error"]["code"] == "RATE_LIMITED"

        # A different session has an independent limit.
        response = client.post(
            "/api/analyze",
            json=payload,
            headers={"X-Session-Id": str(uuid4())},
        )

        assert response.status_code == 200

    assert mock_analysis.await_count == 6