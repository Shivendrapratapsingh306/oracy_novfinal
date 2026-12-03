"""MongoDB access for interview sessions and one-time WebSocket tickets."""
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from app.core.database import get_db

TICKET_TTL = timedelta(seconds=60)


def _now():
    return datetime.now(timezone.utc)


def _hash(ticket: str) -> str:
    return hashlib.sha256(ticket.encode()).hexdigest()


def _db():
    db = get_db()
    if db is None:
        raise RuntimeError("Database not connected.")
    return db


async def create_session(user_id: str, role: str, ai_coaching: bool, context: dict | None) -> tuple[dict, str]:
    session = {
        "_id": str(uuid.uuid4()), "user_id": user_id, "role": role, "ai_coaching": ai_coaching,
        "context": context or {}, "status": "created", "started_at": _now(), "ended_at": None,
        "questions": [], "transcript": [], "evidence": [], "report": None, "attire": None, "duration_ms": 0,
        "interviewer": "offline",
    }
    await _db()["interview_sessions"].insert_one(session)
    ticket = secrets.token_urlsafe(32)
    await _db()["interview_tickets"].insert_one({
        "_id": _hash(ticket), "session_id": session["_id"], "user_id": user_id,
        "expires_at": _now() + TICKET_TTL, "used": False,
    })
    return session, ticket


async def redeem_ticket(ticket: str | None) -> dict | None:
    """Marks the ticket used and returns its interview session, or None if it is missing, used or expired."""
    if not ticket or len(ticket) > 200:
        return None
    record = await _db()["interview_tickets"].find_one_and_update(
        {"_id": _hash(ticket), "used": False, "expires_at": {"$gt": _now()}},
        {"$set": {"used": True}},
    )
    if record is None:
        return None
    return await _db()["interview_sessions"].find_one({"_id": record["session_id"], "user_id": record["user_id"]})


async def update_session(session_id: str, user_id: str, fields: dict):
    await _db()["interview_sessions"].update_one({"_id": session_id, "user_id": user_id}, {"$set": fields})


async def get_session(session_id: str, user_id: str) -> dict | None:
    return await _db()["interview_sessions"].find_one({"_id": session_id, "user_id": user_id})


async def list_sessions(user_id: str, limit: int = 50) -> list[dict]:
    cursor = _db()["interview_sessions"].find(
        {"user_id": user_id, "status": "complete"},
        {"evidence": 0, "transcript": 0, "context": 0},
    ).sort("started_at", -1).limit(limit)
    return [item async for item in cursor]
