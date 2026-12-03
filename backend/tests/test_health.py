from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health():
    # No lifespan here, so MongoDB is not connected: the API still answers and says so.
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "unavailable", "speech": "loading"}
