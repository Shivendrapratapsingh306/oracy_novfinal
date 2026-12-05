"""Lets the signed-in browser report its own activity (page views, sign-out, quiz results, PDF downloads)."""
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.database import get_db
from app.core.security import get_current_user
from app.services.activity import CLIENT_EVENTS, log_event
from app.services.client_info import client_context

router = APIRouter()

# Same page reported again within this many seconds is ignored (stops refresh spam filling the log).
PAGE_VIEW_GAP_S = 20
_recent: dict[tuple[str, str], float] = {}


class ActivityIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str = Field(max_length=40)
    path: str | None = Field(default=None, max_length=200)
    meta: dict[str, str | int | float | bool | None] = Field(default_factory=dict, max_length=12)


@router.post("/activity", status_code=status.HTTP_204_NO_CONTENT)
async def track(payload: ActivityIn, request: Request, user: dict = Depends(get_current_user)):
    if payload.type not in CLIENT_EVENTS:
        raise HTTPException(status_code=422, detail="Unknown activity type.")
    now = time.monotonic()
    if payload.type == "page_view":
        key = (user["_id"], payload.path or "")
        if now - _recent.get(key, 0) < PAGE_VIEW_GAP_S:
            return
        _recent[key] = now
        if len(_recent) > 20000:
            _recent.clear()
    db = get_db()
    if db is not None:
        await db["users"].update_one({"_id": user["_id"]}, {"$set": {"last_seen_at": datetime.now(timezone.utc)}})
    # Keep the last known location; this request only brings the IP and device.
    location = {k: v for k, v in (user.get("last_context") or {}).items() if k in ("city", "region", "country", "timezone")}
    meta = {key: (value[:120] if isinstance(value, str) else value) for key, value in payload.meta.items()}
    if payload.path:
        meta["path"] = payload.path
    await log_event(payload.type, user["_id"], user.get("email"), meta, context={**client_context(request), **location})
