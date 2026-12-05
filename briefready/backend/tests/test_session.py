import pytest

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from backend.app.session import get_session_id


# Isolated application for testing session validation
test_app = FastAPI()


@test_app.get("/test-session")
def check_session(session_id: str = Depends(get_session_id)):
    return {"session_id": session_id}


client = TestClient(test_app)

VALID_SESSION_ID = "550e8400-e29b-41d4-a716-446655440000"


def test_valid_session_id():
    response = client.get(
        "/test-session",
        headers={"X-Session-Id": VALID_SESSION_ID},
    )

    assert response.status_code == 200
    assert response.json() == {
        "session_id": VALID_SESSION_ID
    }


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"X-Session-Id": ""},
        {"X-Session-Id": "invalid-uuid"},
        {"X-Session-Id": "12345"},
    ],
)
def test_invalid_session_id(headers):
    response = client.get("/test-session", headers=headers)

    assert response.status_code == 422


def test_session_id_normalization():
    response = client.get(
        "/test-session",
        headers={"X-Session-Id": VALID_SESSION_ID.upper()},
    )

    assert response.status_code == 200
    assert response.json()["session_id"] == VALID_SESSION_ID