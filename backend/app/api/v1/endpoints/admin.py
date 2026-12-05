"""Admin panel API: users, interviews, proctoring and the activity log.

Only accounts whose email is listed in ADMIN_EMAILS can call these endpoints. Passwords, interview evidence and
transcripts are never returned in lists.
"""
from collections import Counter
from datetime import datetime, timedelta, timezone
import re

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_current_user
from app.services.activity import EVENT_TYPES
from app.services.client_info import location_text

ONLINE_MINUTES = 5

router = APIRouter()

SCAN_LIMIT = 5000  # documents read for statistics; enough for a college or small company deployment


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if not settings.is_admin_email(user.get("email")):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access only.")
    return user


def _db():
    db = get_db()
    if db is None:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database not connected.")
    return db


def _aware(value):
    if isinstance(value, datetime) and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _overall(doc: dict):
    return ((doc.get("report") or {}).get("stats") or {}).get("overall")


def _integrity(doc: dict):
    return ((doc.get("proctoring") or {}).get("integrity") or {}).get("score")


def _avg(values):
    values = [v for v in values if isinstance(v, (int, float))]
    return round(sum(values) / len(values), 1) if values else None


SESSION_FIELDS = {"user_id": 1, "role": 1, "status": 1, "started_at": 1, "ended_at": 1, "duration_ms": 1,
                  "interviewer": 1, "report.stats.overall": 1, "report.stats.speech.score": 1,
                  "report.stats.body.score": 1, "proctoring.events.code": 1, "proctoring.terminated": 1,
                  "proctoring.integrity": 1}


def _session_row(doc: dict, users: dict[str, dict]) -> dict:
    stats = (doc.get("report") or {}).get("stats") or {}
    proctoring = doc.get("proctoring") or {}
    owner = users.get(doc.get("user_id"), {})
    return {
        "id": doc["_id"], "user_id": doc.get("user_id"), "user_name": owner.get("name"), "user_email": owner.get("email"),
        "role": doc.get("role"), "status": doc.get("status"), "started_at": doc.get("started_at"),
        "duration_ms": doc.get("duration_ms", 0), "overall": stats.get("overall"),
        "speech_score": (stats.get("speech") or {}).get("score"), "body_score": (stats.get("body") or {}).get("score"),
        "integrity": _integrity(doc), "warnings": len(proctoring.get("events") or []),
        "terminated": bool(proctoring.get("terminated")),
    }


async def _user_map(ids) -> dict[str, dict]:
    ids = [i for i in set(ids) if i]
    if not ids:
        return {}
    cursor = _db()["users"].find({"_id": {"$in": ids}}, {"name": 1, "email": 1})
    return {doc["_id"]: doc async for doc in cursor}


@router.get("/admin/overview")
async def overview(days: int = Query(30, ge=7, le=365), _: dict = Depends(require_admin)):
    db = _db()
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=days)
    week = now - timedelta(days=7)

    users = [doc async for doc in db["users"].find({}, {"created_at": 1, "last_login_at": 1}).limit(SCAN_LIMIT)]
    sessions = [doc async for doc in db["interview_sessions"].find({}, SESSION_FIELDS).sort("started_at", -1).limit(SCAN_LIMIT)]
    complete = [s for s in sessions if s.get("status") == "complete"]
    proctored = [s for s in sessions if s.get("proctoring")]

    day_keys = [(since + timedelta(days=i + 1)).date().isoformat() for i in range(days)]
    signups = Counter(_aware(u["created_at"]).date().isoformat() for u in users if u.get("created_at") and _aware(u["created_at"]) >= since)
    started = Counter(_aware(s["started_at"]).date().isoformat() for s in sessions if s.get("started_at") and _aware(s["started_at"]) >= since)
    scores_by_day: dict[str, list] = {}
    for s in complete:
        if s.get("started_at") and _aware(s["started_at"]) >= since and _overall(s) is not None:
            scores_by_day.setdefault(_aware(s["started_at"]).date().isoformat(), []).append(_overall(s))

    warning_codes = Counter(event.get("code", "other") for s in proctored for event in (s["proctoring"].get("events") or []))
    integrity_scores = [_integrity(s) for s in proctored if _integrity(s) is not None]
    bands = Counter("High" if v >= 80 else "Medium" if v >= 50 else "Low" for v in integrity_scores)
    overall_scores = [_overall(s) for s in complete if _overall(s) is not None]
    score_bands = Counter(f"{min(90, int(v) // 10 * 10)}-{min(100, int(v) // 10 * 10 + 9)}" for v in overall_scores)

    return {
        "generated_at": now, "days": days,
        "totals": {
            "users": len(users),
            "new_users_7d": sum(1 for u in users if u.get("created_at") and _aware(u["created_at"]) >= week),
            "active_users_7d": sum(1 for u in users if u.get("last_login_at") and _aware(u["last_login_at"]) >= week),
            "interviews": len(sessions), "completed": len(complete),
            "abandoned": sum(1 for s in sessions if s.get("status") == "abandoned"),
            "avg_overall": _avg(overall_scores),
            "avg_speech": _avg((((s.get("report") or {}).get("stats") or {}).get("speech") or {}).get("score") for s in complete),
            "avg_body": _avg((((s.get("report") or {}).get("stats") or {}).get("body") or {}).get("score") for s in complete),
            "proctored": len(proctored), "avg_integrity": _avg(integrity_scores),
            "terminated": sum(1 for s in proctored if s["proctoring"].get("terminated")),
        },
        "daily": [{"date": d, "signups": signups.get(d, 0), "interviews": started.get(d, 0),
                   "avg_overall": _avg(scores_by_day.get(d, []))} for d in day_keys],
        "top_roles": [{"role": role, "count": n} for role, n in Counter(
            (s.get("role") or "").strip().title() for s in sessions if s.get("role")).most_common(8)],
        "score_distribution": [{"band": band, "count": score_bands.get(band, 0)} for band in
                               [f"{b}-{b + 9}" for b in range(0, 100, 10)]],
        "integrity_bands": {band: bands.get(band, 0) for band in ("High", "Medium", "Low")},
        "warning_codes": [{"code": code, "count": n} for code, n in warning_codes.most_common()],
    }


@router.get("/admin/users")
async def list_users(q: str = Query("", max_length=100), skip: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=200),
                     _: dict = Depends(require_admin)):
    db = _db()
    query = {}
    if q.strip():
        pattern = re.escape(q.strip())
        query = {"$or": [{"email": {"$regex": pattern, "$options": "i"}}, {"name": {"$regex": pattern, "$options": "i"}}]}
    total = await db["users"].count_documents(query)
    cursor = db["users"].find(query, {"password_hash": 0}).sort("created_at", -1).skip(skip).limit(limit)
    users = [doc async for doc in cursor]
    ids = [u["_id"] for u in users]
    per_user: dict[str, list] = {}
    async for s in db["interview_sessions"].find({"user_id": {"$in": ids}}, SESSION_FIELDS).limit(SCAN_LIMIT):
        per_user.setdefault(s["user_id"], []).append(s)
    rows = []
    for u in users:
        mine = per_user.get(u["_id"], [])
        done = [s for s in mine if s.get("status") == "complete"]
        last = max((_aware(s["started_at"]) for s in mine if s.get("started_at")), default=None)
        context = u.get("last_context") or {}
        seen = _aware(u.get("last_seen_at"))
        rows.append({
            "id": u["_id"], "name": u.get("name"), "email": u.get("email"), "created_at": u.get("created_at"),
            "last_login_at": u.get("last_login_at"), "last_seen_at": seen, "login_count": u.get("login_count", 0),
            "online": bool(seen and seen >= datetime.now(timezone.utc) - timedelta(minutes=ONLINE_MINUTES)),
            "location": location_text(context), "signup_location": location_text(u.get("signup_context")),
            "device": " · ".join(x for x in (context.get("device"), context.get("os"), context.get("browser")) if x) or None,
            "ip": context.get("ip"), "last_interview_at": last, "interviews": len(mine),
            "completed": len(done), "avg_overall": _avg(_overall(s) for s in done),
            "avg_integrity": _avg(_integrity(s) for s in mine), "is_admin": settings.is_admin_email(u.get("email")),
        })
    return {"total": total, "users": rows}


@router.get("/admin/users/{user_id}")
async def user_detail(user_id: str, _: dict = Depends(require_admin)):
    db = _db()
    user = await db["users"].find_one({"_id": user_id}, {"password_hash": 0})
    if user is None:
        raise HTTPException(status_code=404, detail="User not found.")
    sessions = [s async for s in db["interview_sessions"].find({"user_id": user_id}, SESSION_FIELDS).sort("started_at", -1).limit(100)]
    events = [e async for e in db["activity_log"].find({"user_id": user_id}, {"expires_at": 0}).sort("at", -1).limit(100)]
    owner = {user_id: user}
    return {"user": {**user, "id": user["_id"], "is_admin": settings.is_admin_email(user.get("email")),
                     "location": location_text(user.get("last_context")), "signup_location": location_text(user.get("signup_context"))},
            "interviews": [_session_row(s, owner) for s in sessions],
            "activity": [_log_row(e, e.get("email")) for e in events]}


@router.get("/admin/interviews")
async def list_interviews(status_filter: str = Query("", alias="status", max_length=20), flagged: bool = False,
                          skip: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=200), _: dict = Depends(require_admin)):
    db = _db()
    query: dict = {}
    if status_filter:
        query["status"] = status_filter
    if flagged:
        query["proctoring.events.0"] = {"$exists": True}
    total = await db["interview_sessions"].count_documents(query)
    cursor = db["interview_sessions"].find(query, SESSION_FIELDS).sort("started_at", -1).skip(skip).limit(limit)
    sessions = [s async for s in cursor]
    users = await _user_map(s.get("user_id") for s in sessions)
    return {"total": total, "interviews": [_session_row(s, users) for s in sessions]}


@router.get("/admin/interviews/{session_id}")
async def interview_detail(session_id: str, _: dict = Depends(require_admin)):
    doc = await _db()["interview_sessions"].find_one({"_id": session_id}, {"evidence": 0, "ws_ticket": 0})
    if doc is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    users = await _user_map([doc.get("user_id")])
    return {**_session_row(doc, users), "questions": doc.get("questions", []), "transcript": doc.get("transcript", []),
            "proctoring": doc.get("proctoring"), "report": doc.get("report"), "attire": doc.get("attire"),
            "answers": doc.get("answers", [])}


@router.get("/admin/logs")
async def activity_logs(event_type: str = Query("", alias="type", max_length=40), q: str = Query("", max_length=100),
                        skip: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=500), _: dict = Depends(require_admin)):
    db = _db()
    query: dict = {}
    if event_type:
        if event_type not in EVENT_TYPES:
            raise HTTPException(status_code=422, detail="Unknown event type.")
        query["type"] = event_type
    if q.strip():
        query["email"] = {"$regex": re.escape(q.strip()), "$options": "i"}
    total = await db["activity_log"].count_documents(query)
    cursor = db["activity_log"].find(query, {"expires_at": 0}).sort("at", -1).skip(skip).limit(limit)
    logs = [doc async for doc in cursor]
    users = await _user_map(e.get("user_id") for e in logs if not e.get("email"))
    rows = [_log_row(e, e.get("email") or users.get(e.get("user_id"), {}).get("email")) for e in logs]
    return {"total": total, "types": list(EVENT_TYPES), "logs": rows}


def _log_row(e: dict, email: str | None) -> dict:
    context = e.get("context") or {}
    return {"id": e["_id"], "type": e["type"], "user_id": e.get("user_id"), "email": email, "meta": e.get("meta") or {},
            "at": e["at"], "location": location_text(context), "ip": context.get("ip"), "device": context.get("device"),
            "os": context.get("os"), "browser": context.get("browser"), "timezone": context.get("timezone")}


@router.get("/admin/tracking")
async def tracking(days: int = Query(7, ge=1, le=90), _: dict = Depends(require_admin)):
    """Who is online, recent sign-ins and sign-ups with time, place and device, and where users come from."""
    db = _db()
    now = datetime.now(timezone.utc)
    online_since = now - timedelta(minutes=ONLINE_MINUTES)
    online = [u async for u in db["users"].find({"last_seen_at": {"$gte": online_since}}, {"password_hash": 0}).limit(200)]
    auth_types = ["login", "signup", "login_failed", "logout"]
    events = [e async for e in db["activity_log"].find(
        {"type": {"$in": auth_types}, "at": {"$gte": now - timedelta(days=days)}}, {"expires_at": 0}).sort("at", -1).limit(SCAN_LIMIT)]
    places, countries, devices, systems, browsers = Counter(), Counter(), Counter(), Counter(), Counter()
    by_hour = Counter()
    for e in events:
        if e["type"] not in ("login", "signup"):
            continue
        context = e.get("context") or {}
        if location_text(context):
            places[location_text(context)] += 1
        if context.get("country"):
            countries[context["country"]] += 1
        devices[context.get("device") or "Unknown"] += 1
        systems[context.get("os") or "Unknown"] += 1
        browsers[context.get("browser") or "Unknown"] += 1
        by_hour[_aware(e["at"]).hour] += 1
    top = lambda counter, n=8: [{"label": k, "count": v} for k, v in counter.most_common(n)]
    return {
        "days": days,
        "online_now": [{"id": u["_id"], "name": u.get("name"), "email": u.get("email"), "last_seen_at": u.get("last_seen_at"),
                        "location": location_text(u.get("last_context")), "device": (u.get("last_context") or {}).get("device")}
                       for u in online],
        "counts": {t: sum(1 for e in events if e["type"] == t) for t in auth_types},
        "recent": [_log_row(e, e.get("email")) for e in events[:100]],
        "locations": top(places), "countries": top(countries), "devices": top(devices), "systems": top(systems),
        "browsers": top(browsers), "by_hour_utc": [by_hour.get(h, 0) for h in range(24)],
    }
