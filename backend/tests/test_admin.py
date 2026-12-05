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


def test_sign_in_location_device_and_activity_are_tracked(client, monkeypatch):
    boss = admin_headers(client, monkeypatch)
    phone = {"User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
             "X-Forwarded-For": "49.36.10.20, 10.0.0.1"}
    client.post("/api/v1/auth/signup", headers=phone, json={
        "name": "Ravi", "email": "ravi@example.com", "password": "secret123",
        "client": {"city": "Nagpur", "region": "MH", "country": "IN", "timezone": "Asia/Kolkata"}})
    token = client.post("/api/v1/auth/login", headers=phone, json={
        "email": "ravi@example.com", "password": "secret123", "client": {"city": "Pune", "country": "IN"}}).json()["access_token"]
    ravi = {"Authorization": f"Bearer {token}", **phone}
    assert client.post("/api/v1/activity", json={"type": "page_view", "path": "/dashboard"}, headers=ravi).status_code == 204
    assert client.post("/api/v1/activity", json={"type": "page_view", "path": "/dashboard"}, headers=ravi).status_code == 204
    assert client.post("/api/v1/activity", json={"type": "hack"}, headers=ravi).status_code == 422

    users = client.get("/api/v1/admin/users?q=ravi", headers=boss).json()["users"]
    assert users[0]["location"] == "Pune, IN" and users[0]["signup_location"] == "Nagpur, MH, IN"
    assert users[0]["device"] == "Mobile · Android · Chrome" and users[0]["ip"] == "49.36.10.20"
    assert users[0]["online"] is True and users[0]["login_count"] == 1

    track = client.get("/api/v1/admin/tracking", headers=boss).json()
    assert track["counts"]["login"] == 1 and track["counts"]["signup"] >= 1
    assert {"label": "Mobile", "count": 2} in track["devices"]
    assert any(u["email"] == "ravi@example.com" for u in track["online_now"])
    views = client.get("/api/v1/admin/logs?type=page_view", headers=boss).json()
    assert views["total"] == 1  # the repeat within 20 s was ignored
    assert views["logs"][0]["location"] == "Pune, IN" and views["logs"][0]["meta"]["path"] == "/dashboard"


def test_answer_marks_are_saved(client):
    asha = make_user(client)
    created = client.post("/api/v1/interviews/sessions", json={"role": "Data Analyst"}, headers=asha).json()
    marks = {"answers": [{"q": "What is a join?", "kind": "technical", "topic": "SQL", "score": 7, "verdict": "Good",
                          "criteria": {"accuracy": 8}, "correct": "You covered joins.", "missing": ""}]}
    url = f"/api/v1/interviews/{created['session_id']}/answers"
    assert client.post(url, json=marks, headers=asha).status_code == 204
    assert client.get(f"/api/v1/interviews/{created['session_id']}", headers=asha).json()["answers"][0]["score"] == 7
    assert client.post(url, json={"answers": [{**marks["answers"][0], "score": 11}]}, headers=asha).status_code == 422
