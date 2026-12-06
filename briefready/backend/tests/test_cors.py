from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.config import settings


client = TestClient(app)


def test_allowed_origin():
    response = client.options(
        "/api/analyze",
        headers={
            "Origin": settings.frontend_origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type, X-Session-Id",
        },
    )

    assert response.status_code == 200
    assert (
        response.headers["access-control-allow-origin"]
        == settings.frontend_origin
    )


def test_disallowed_origin():
    response = client.options(
        "/api/analyze",
        headers={
            "Origin": "https://unauthorized-example.com",
            "Access-Control-Request-Method": "POST",
        },
    )

    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers