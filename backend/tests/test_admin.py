from app.core.config import settings
from tests.conftest import make_user


def admin_headers(client, monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", "boss@example.com, other@x.com")
    return make_user(client, "boss@example.com")


def test_admin_endpoints_need_an_admin_email(client, monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", "boss@example.com")
    normal = make_user(client)
    assert client.get("/api/v1/admin/overview", headers=normal).status_code == 403
    assert client.get("/api/v1/admin/overview").status_code == 401
    assert client.get("/api/v1/auth/me", headers=normal).json()["is_admin"] is False


def test_admin_sees_users_interviews_and_activity(client, monkeypatch):
    boss = admin_headers(client, monkeypatch)
    assert client.get("/api/v1/auth/me", headers=boss).json()["is_admin"] is True
    asha = make_user(client)
    client.post("/api/v1/auth/login", json={"email": "asha@example.com", "password": "wrong-pass"})
    client.post("/api/v1/auth/login", json={"email": "asha@example.com", "password": "secret123"})
    created = client.post("/api/v1/interviews/sessions", json={"role": "Data Analyst"}, headers=asha).json()
    log = {"events": [{"at_ms": 5000, "code": "phone", "reason": "A mobile phone was detected."}], "terminated": False}
    assert client.post(f"/api/v1/interviews/{created['session_id']}/proctoring", json=log, headers=asha).status_code == 204

    overview = client.get("/api/v1/admin/overview?days=7", headers=boss).json()
    assert overview["totals"]["users"] == 2
    assert overview["totals"]["interviews"] == 1
    assert overview["totals"]["avg_integrity"] == 70
    assert overview["warning_codes"] == [{"code": "phone", "count": 1}]
    assert len(overview["daily"]) == 7
    assert overview["top_roles"][0] == {"role": "Data Analyst", "count": 1}

    users = client.get("/api/v1/admin/users?q=asha", headers=boss).json()
    assert users["total"] == 1 and users["users"][0]["interviews"] == 1
    assert "password_hash" not in users["users"][0]
    detail = client.get(f"/api/v1/admin/users/{users['users'][0]['id']}", headers=boss).json()
    assert "password_hash" not in detail["user"]
    assert {e["type"] for e in detail["activity"]} >= {"signup", "login", "login_failed", "interview_started", "proctoring_saved"}

    flagged = client.get("/api/v1/admin/interviews?flagged=true", headers=boss).json()
    assert flagged["total"] == 1 and flagged["interviews"][0]["user_email"] == "asha@example.com"
    assert flagged["interviews"][0]["integrity"] == 70

    logs = client.get("/api/v1/admin/logs?type=login_failed", headers=boss).json()
    assert logs["total"] == 1 and logs["logs"][0]["email"] == "asha@example.com"
    assert client.get("/api/v1/admin/logs?type=bogus", headers=boss).status_code == 422
