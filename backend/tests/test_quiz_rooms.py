from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.endpoints import quiz_rooms
from app.core.security import get_current_user

app = FastAPI()
app.include_router(quiz_rooms.router)
app.dependency_overrides[get_current_user] = lambda: {"_id": "u1", "name": "Host"}
client = TestClient(app)


def _room():
    return client.post("/quiz/rooms", json={"mode": "proctor", "count": 5}).json()


def test_relay_and_limit():
    room = _room()
    code, token = room["code"], room["host_token"]
    with client.websocket_connect(f"/quiz/rooms/{code}/ws?name=Host&token={token}") as host:
        assert host.receive_json()["role"] == "host"
        guests = []
        from contextlib import ExitStack
        with ExitStack() as stack:
            for i in range(quiz_rooms.MAX_GUESTS):
                g = stack.enter_context(client.websocket_connect(f"/quiz/rooms/{code}/ws?name=G{i}"))
                welcome = g.receive_json()
                assert welcome["role"] == "guest"
                guests.append((g, welcome["id"]))
                assert host.receive_json()["type"] == "joined"
            extra = stack.enter_context(client.websocket_connect(f"/quiz/rooms/{code}/ws?name=Late"))
            assert extra.receive_json()["type"] == "error"
            g0, id0 = guests[0]
            g0.send_json({"type": "status", "warnings": 1, "answered": 2})
            status = host.receive_json()
            assert status["type"] == "status" and status["warnings"] == 1 and status["from"] == id0


def test_unknown_room():
    with client.websocket_connect("/quiz/rooms/NOPE00/ws") as ws:
        assert ws.receive_json()["type"] == "error"
