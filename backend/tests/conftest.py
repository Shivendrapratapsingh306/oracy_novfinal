import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

from app.core import database
from app.core.config import settings


@pytest.fixture()
def client(monkeypatch):
    """App client backed by an in-memory MongoDB stand-in (no real database needed)."""
    async def fake_connect():
        database.client = AsyncMongoMockClient()
        database.db = database.client[settings.mongodb_db_name]
        await database.ensure_indexes(database.db)

    async def fake_close():
        database.client = database.db = None

    async def fake_ping():
        return database.db is not None

    monkeypatch.setattr(settings, "interview_prewarm_models", False)
    import app.main as main
    monkeypatch.setattr(main, "connect_to_mongo", fake_connect)
    monkeypatch.setattr(main, "close_mongo_connection", fake_close)
    from app.api.v1.endpoints import health
    monkeypatch.setattr(health, "ping", fake_ping)
    with TestClient(main.app) as test_client:
        yield test_client


def make_user(client, email="asha@example.com"):
    response = client.post("/api/v1/auth/signup", json={"name": "Asha", "email": email, "password": "secret123"})
    assert response.status_code == 201, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}
