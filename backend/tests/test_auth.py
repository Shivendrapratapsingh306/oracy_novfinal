"""Sign-up / sign-in tests. They use an in-memory MongoDB stand-in, so no database is needed."""


def signup(client, email="asha@example.com", password="secret123"):
    return client.post("/api/v1/auth/signup", json={"name": "Asha", "email": email, "password": password})


def test_health(client):
    assert client.get("/api/v1/health").json() == {"status": "ok", "database": "ok", "speech": "loading"}


def test_signup_login_me(client):
    response = signup(client)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["email"] == "asha@example.com" and body["user"]["name"] == "Asha"
    assert body["token_type"] == "bearer" and body["access_token"]

    login = client.post("/api/v1/auth/login", json={"email": "ASHA@example.com", "password": "secret123"})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]

    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200 and me.json()["email"] == "asha@example.com"


def test_duplicate_email(client):
    signup(client)
    assert signup(client).status_code == 409


def test_wrong_password_and_unknown_user(client):
    signup(client)
    wrong = client.post("/api/v1/auth/login", json={"email": "asha@example.com", "password": "nope-nope"})
    unknown = client.post("/api/v1/auth/login", json={"email": "who@example.com", "password": "secret123"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json()["detail"] == unknown.json()["detail"]


def test_short_password_rejected(client):
    assert signup(client, password="short").status_code == 422


def test_me_requires_token(client):
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer junk"}).status_code == 401
