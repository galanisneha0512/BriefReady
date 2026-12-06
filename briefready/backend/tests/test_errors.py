import pytest

from fastapi.testclient import TestClient

from ai.schemas import AnalyzeRequest
from backend.app.main import app
from backend.app.errors import APIError

from backend.app.config import settings


@pytest.fixture
def client():
    return TestClient(
        app,
        raise_server_exceptions=False,
    )


@app.post("/test-errors/validate", include_in_schema=False)
async def validate_request(payload: AnalyzeRequest):
    return {"status": "ok"}


@app.get("/test-errors/not-found", include_in_schema=False)
async def raise_not_found():
    raise APIError(
        status_code=404,
        code="NOT_FOUND",
        message="Brief not found.",
    )


@app.get("/test-errors/unexpected", include_in_schema=False)
async def raise_unexpected_error():
    raise RuntimeError("Sensitive internal error details")


def test_custom_api_error(client):
    response = client.get("/test-errors/not-found")

    assert response.status_code == 404

    assert response.json() == {
        "error": {
            "code": "NOT_FOUND",
            "message": "Brief not found.",
        }
    }


@pytest.mark.parametrize("raw_text", ["", "   "])
def test_empty_input(client, raw_text):
    response = client.post(
        "/test-errors/validate",
        json={"raw_text": raw_text},
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "EMPTY_INPUT"


def test_missing_input(client):
    response = client.post(
        "/test-errors/validate",
        json={},
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "EMPTY_INPUT"


def test_input_too_long(client):
    response = client.post(
        "/test-errors/validate",
        json={"raw_text": "a" * 5001},
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "INPUT_TOO_LONG"


def test_invalid_project_type(client):
    response = client.post(
        "/test-errors/validate",
        json={
            "raw_text": "Need a bakery website",
            "project_type": "invalid",
        },
    )

    assert response.status_code == 422
    assert (
        response.json()["error"]["code"]
        == "INVALID_PROJECT_TYPE"
    )


def test_malformed_json(client):
    response = client.post(
        "/test-errors/validate",
        content="{invalid json",
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422
    assert (
        response.json()["error"]["code"]
        == "VALIDATION_ERROR"
    )


def test_unexpected_error(client):
    response = client.get("/test-errors/unexpected")

    assert response.status_code == 500

    assert response.json() == {
        "error": {
            "code": "INTERNAL_ERROR",
            "message": "An unexpected error occurred. Please try again.",
        }
    }

    assert "Sensitive internal error details" not in response.text


def test_valid_request(client):
    response = client.post(
        "/test-errors/validate",
        json={
            "raw_text": "Need a bakery website",
            "project_type": "website",
        },
    )

    assert response.status_code == 200

def test_unknown_route(client):
    response = client.get("/nonexistent-route")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


def test_method_not_allowed(client):
    response = client.post("/health")

    assert response.status_code == 405

    assert (
        response.json()["error"]["code"]
        == "METHOD_NOT_ALLOWED"
    )

    assert "GET" in response.headers["allow"]


def test_unexpected_error_allowed_origin(client):
    response = client.get(
        "/test-errors/unexpected",
        headers={"Origin": settings.frontend_origin},
    )

    assert response.status_code == 500

    assert (
        response.json()["error"]["code"]
        == "INTERNAL_ERROR"
    )

    assert (
        response.headers["access-control-allow-origin"]
        == settings.frontend_origin
    )

    assert "Origin" in response.headers["vary"]


def test_unexpected_error_disallowed_origin(client):
    response = client.get(
        "/test-errors/unexpected",
        headers={"Origin": "https://unauthorized.example.com"},
    )

    assert response.status_code == 500

    assert (
        "access-control-allow-origin"
        not in response.headers
    )