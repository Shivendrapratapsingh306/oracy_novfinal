"""Group quiz rooms: a tiny in-memory signalling hub.

The host (signed in) creates a room and shares the link. Up to MAX_GUESTS guests join with a display name. The server only
relays WebRTC signalling and small quiz messages; camera, microphone and screen video go browser-to-browser, never through here.
Rooms live in memory (single server), so they disappear on restart, which is fine for a live session.
"""
import json
import os
import secrets
import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ConfigDict, Field

from app.core.security import get_current_user

router = APIRouter()

MAX_GUESTS = 5
ROOM_TTL_SECONDS = 4 * 3600
MAX_MESSAGE_BYTES = 200_000
_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


@router.get("/quiz/turn")
async def turn_servers() -> dict:
    """Short-lived TURN credentials from Cloudflare (optional). Returns an empty list when not configured."""
    key_id, token = os.getenv("CF_TURN_KEY_ID"), os.getenv("CF_TURN_API_TOKEN")
    if not key_id or not token:
        return {"iceServers": []}
    try:
        import httpx

        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.post(
                f"https://rtc.live.cloudflare.com/v1/turn/keys/{key_id}/credentials/generate-ice-servers",
                headers={"Authorization": f"Bearer {token}"}, json={"ttl": 4 * 3600},
            )
        response.raise_for_status()
        servers = response.json().get("iceServers", [])
        return {"iceServers": servers if isinstance(servers, list) else []}
    except Exception:  # noqa: BLE001 - video still tries direct connections
        return {"iceServers": []}


class Member:
    def __init__(self, member_id: str, name: str, role: str, socket: WebSocket):
        self.id = member_id
        self.name = name
        self.role = role
        self.socket = socket

    def public(self) -> dict:
        return {"id": self.id, "name": self.name, "role": self.role}


class Room:
    def __init__(self, code: str, host_token: str, mode: str, count: int, host_name: str):
        self.code = code
        self.host_token = host_token
        self.mode = mode
        self.count = count
        self.host_name = host_name
        self.created = time.time()
        self.members: dict[str, Member] = {}
        self.quiz: dict | None = None  # set when the host starts

    def guests(self) -> list[Member]:
        return [m for m in self.members.values() if m.role == "guest"]

    def host(self) -> Member | None:
        return next((m for m in self.members.values() if m.role == "host"), None)


rooms: dict[str, Room] = {}


def _purge() -> None:
    now = time.time()
    for code in [c for c, r in rooms.items() if now - r.created > ROOM_TTL_SECONDS]:
        rooms.pop(code, None)


class CreateRoom(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["proctor", "participate"] = "proctor"
    count: int = Field(default=10, ge=3, le=30)
    name: str = Field(default="Host", min_length=1, max_length=40)


@router.post("/quiz/rooms")
async def create_room(payload: CreateRoom, user: dict = Depends(get_current_user)):
    _purge()
    code = "".join(secrets.choice(_ALPHABET) for _ in range(6))
    while code in rooms:
        code = "".join(secrets.choice(_ALPHABET) for _ in range(6))
    token = secrets.token_urlsafe(24)
    rooms[code] = Room(code, token, payload.mode, payload.count, payload.name.strip() or str(user.get("name", "Host")))
    return {"code": code, "host_token": token, "max_guests": MAX_GUESTS}


@router.get("/quiz/rooms/{code}")
async def room_info(code: str):
    room = rooms.get(code.upper())
    if room is None:
        raise HTTPException(status_code=404, detail="This quiz room does not exist or has ended.")
    return {
        "code": room.code, "mode": room.mode, "count": room.count, "host_name": room.host_name,
        "guests": len(room.guests()), "full": len(room.guests()) >= MAX_GUESTS, "started": room.quiz is not None,
    }


async def _send(member: Member, message: dict) -> None:
    try:
        await member.socket.send_text(json.dumps(message))
    except Exception:
        pass


async def _broadcast(room: Room, message: dict, skip: str | None = None) -> None:
    for member in list(room.members.values()):
        if member.id != skip:
            await _send(member, message)


@router.websocket("/quiz/rooms/{code}/ws")
async def room_socket(socket: WebSocket, code: str, name: str = "Guest", token: str = ""):
    room = rooms.get(code.upper())
    await socket.accept()
    if room is None:
        await socket.send_text(json.dumps({"type": "error", "message": "This quiz room does not exist or has ended."}))
        await socket.close(code=4004)
        return

    is_host = bool(token) and secrets.compare_digest(token, room.host_token)
    if is_host and room.host() is not None:
        await socket.send_text(json.dumps({"type": "error", "message": "The host is already connected in another tab."}))
        await socket.close(code=4009)
        return
    if not is_host and len(room.guests()) >= MAX_GUESTS:
        await socket.send_text(json.dumps({"type": "error", "message": f"This room is full ({MAX_GUESTS} people)."}))
        await socket.close(code=4003)
        return
    if not is_host and room.quiz is not None:
        await socket.send_text(json.dumps({"type": "error", "message": "The quiz has already started."}))
        await socket.close(code=4005)
        return

    member = Member(secrets.token_hex(4), (name.strip() or "Guest")[:40], "host" if is_host else "guest", socket)
    room.members[member.id] = member
    await _send(member, {
        "type": "welcome", "id": member.id, "role": member.role, "mode": room.mode, "count": room.count,
        "members": [m.public() for m in room.members.values() if m.id != member.id], "max_guests": MAX_GUESTS,
    })
    await _broadcast(room, {"type": "joined", "member": member.public()}, skip=member.id)

    try:
        while True:
            raw = await socket.receive_text()
            if len(raw) > MAX_MESSAGE_BYTES:
                continue
            try:
                message = json.loads(raw)
            except ValueError:
                continue
            kind = message.get("type")
            if kind == "signal":  # WebRTC offer / answer / ICE, or a small control message, to one person
                target = room.members.get(str(message.get("to", "")))
                if target is not None:
                    await _send(target, {"type": "signal", "from": member.id, "data": message.get("data")})
            elif kind == "start" and member.role == "host":
                room.quiz = {"questions": message.get("questions"), "started_at": time.time()}
                await _broadcast(room, {"type": "start", "questions": message.get("questions"), "seconds_each": 60}, skip=member.id)
            elif kind == "status" and member.role == "guest":
                host = room.host()
                if host is not None:
                    data = {k: message.get(k) for k in ("warnings", "answered", "finished", "score", "terminated", "reason")}
                    await _send(host, {"type": "status", "from": member.id, **data})
            elif kind == "end" and member.role == "host":
                await _broadcast(room, {"type": "ended"}, skip=member.id)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        room.members.pop(member.id, None)
        if member.role == "host":
            await _broadcast(room, {"type": "ended", "reason": "The host left."})
            for other in list(room.members.values()):
                try:
                    await other.socket.close(code=4006)
                except Exception:
                    pass
            rooms.pop(room.code, None)
        else:
            await _broadcast(room, {"type": "left", "id": member.id})
