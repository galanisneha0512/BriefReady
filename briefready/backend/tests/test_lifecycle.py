from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from backend.app.main import app


def test_database_lifecycle():
    with (
        patch(
            "backend.app.main.connect_db",
            new_callable=AsyncMock,
        ) as mock_connect,
        patch(
            "backend.app.main.close_db",
            new_callable=AsyncMock,
        ) as mock_close,
    ):
        with TestClient(app) as client:
            mock_connect.assert_awaited_once()
            mock_close.assert_not_awaited()

            response = client.get("/health")
            assert response.status_code == 200

        mock_close.assert_awaited_once()