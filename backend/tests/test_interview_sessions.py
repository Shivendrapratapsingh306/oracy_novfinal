import json

import pytest
from starlette.websockets import WebSocketDisconnect

from tests.conftest import make_user

ORIGIN = {"origin": "http://localhost:3000"}


def create(client, headers, role="Python Developer"):
    response = client.post("/api/v1/interviews/sessions", json={"role": role, "resume": {"skills": ["python", "sql"]}},
                           headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def run_empty_interview(client, ticket):
    with client.websocket_connect(f"/api/v1/interviews/live?ticket={ticket}", headers=ORIGIN) as ws:
        ws.send_text(json.dumps({"type": "start", "role": "ignored", "ai_coaching": False, "answer_turns": True}))
        ready = ws.receive_json()
        assert ready["type"] == "ready"
        ws.send_text(json.dumps({"type": "question", "at_ms": 0, "text": "Tell me about yourself."}))
        ws.send_text(json.dumps({"type": "finish"}))
        while (message := ws.receive_json())["type"] != "report":
            pass
        return message


def test_sessions_require_sign_in(client):
    assert client.post("/api/v1/interviews/sessions", json={"role": "x"}).status_code == 401
    assert client.get("/api/v1/interviews").status_code == 401


def test_ws_requires_valid_ticket(client):
    with pytest.raises(WebSocketDisconnect) as missing:
        with client.websocket_connect("/api/v1/interviews/live", headers=ORIGIN) as ws:
            ws.receive_json()
    assert missing.value.code == 1008
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/api/v1/interviews/live?ticket=forged", headers=ORIGIN) as ws:
            ws.receive_json()


def test_ticket_is_single_use_and_report_is_saved(client):
    headers = make_user(client)
    created = create(client, headers)
    report = run_empty_interview(client, created["ws_ticket"])
    assert report["session_id"] == created["session_id"]

    with pytest.raises(WebSocketDisconnect) as reused:
        with client.websocket_connect(f"/api/v1/interviews/live?ticket={created['ws_ticket']}", headers=ORIGIN) as ws:
            ws.receive_json()
    assert reused.value.code == 1008

    history = client.get("/api/v1/interviews", headers=headers).json()["sessions"]
    assert [item["id"] for item in history] == [created["session_id"]]
    detail = client.get(f"/api/v1/interviews/{created['session_id']}", headers=headers).json()
    assert detail["role"] == "Python Developer" and detail["report"]["type"] == "report"
    assert detail["questions"][0]["text"] == "Tell me about yourself."


def test_other_user_cannot_read_session(client):
    owner = make_user(client, "owner@example.com")
    other = make_user(client, "other@example.com")
    created = create(client, owner)
    assert client.get(f"/api/v1/interviews/{created['session_id']}", headers=other).status_code == 404
    transcript = {"turns": [{"speaker": "candidate", "text": "hi", "at_ms": 0}]}
    assert client.post(f"/api/v1/interviews/{created['session_id']}/transcript", json=transcript,
                       headers=other).status_code == 404
    assert client.post(f"/api/v1/interviews/{created['session_id']}/transcript", json=transcript,
                       headers=owner).status_code == 204


def test_attire_tip_is_saved_with_the_session(client):
    headers = make_user(client)
    created = create(client, headers)
    tip = {"verdict": "could-improve", "reason": "Top is close to skin tone.", "undertone": "warm", "depth": "tan",
           "garment_hex": ["#c8a27a"], "shirts": [{"name": "Light blue", "hex": "#CFE2F7"}],
           "blazers": [{"name": "Navy", "hex": "#1F2A44"}]}
    assert client.post(f"/api/v1/interviews/{created['session_id']}/attire", json=tip, headers=headers).status_code == 204
    detail = client.get(f"/api/v1/interviews/{created['session_id']}", headers=headers).json()
    assert detail["attire"]["shirts"][0]["hex"] == "#CFE2F7"
    bad = {**tip, "shirts": [{"name": "x", "hex": "javascript:alert(1)"}]}
    assert client.post(f"/api/v1/interviews/{created['session_id']}/attire", json=bad, headers=headers).status_code == 422


def test_evaluate_answer_with_and_without_llm(client, monkeypatch):
    from app.api.v1.endpoints import interview_sessions as sessions

    headers = make_user(client, "eval@example.com")
    created = client.post("/api/v1/interviews/sessions", json={"role": "SDE"}, headers=headers).json()
    url = f"/api/v1/interviews/{created['session_id']}/evaluate"
    body = {"question": "What is a deadlock?", "answer": "Processes wait for each other forever.", "kind": "technical", "topic": "Operating Systems"}

    monkeypatch.setattr(sessions, "evaluation_available", lambda: False)
    assert client.post(url, json=body, headers=headers).json()["available"] is False

    fake = {"score": 6, "verdict": "Good", "correct": "a", "missing": "b", "better_answer": "c", "follow_up": "d"}
    monkeypatch.setattr(sessions, "evaluation_available", lambda: True)
    monkeypatch.setattr(sessions, "evaluate_answer", lambda *args: fake)
    reply = client.post(url, json=body, headers=headers).json()
    assert reply["available"] is True and reply["score"] == 6
    assert client.post(url, json=body).status_code in {401, 403}
