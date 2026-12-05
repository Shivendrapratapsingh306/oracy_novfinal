"""Activity log for the admin panel: sign-ups, sign-ins, interviews, proctoring, resume analyses.

Logging never breaks the request that triggered it. Entries expire after ACTIVITY_LOG_DAYS (default 180).
"""
import logging
import uuid
from datetime import datetime, timedelta, timezone

from app.core.config import settings
from app.core.database import get_db

logger = logging.getLogger(__name__)

EVENT_TYPES = ("signup", "login", "login_failed", "logout", "page_view", "interview_started", "interview_completed",
               "interview_abandoned", "proctoring_saved", "resume_analyzed", "quiz_completed", "report_downloaded")
# Events the browser may report itself through POST /activity.
CLIENT_EVENTS = ("page_view", "logout", "quiz_completed", "report_downloaded")


async def log_event(event_type: str, user_id: str | None = None, email: str | None = None, meta: dict | None = None,
                    context: dict | None = None):
    db = get_db()
    if db is None:
        return
    now = datetime.now(timezone.utc)
    try:
        await db["activity_log"].insert_one({
            "_id": str(uuid.uuid4()), "type": event_type, "user_id": user_id, "email": email, "meta": meta or {},
            "context": context or {}, "at": now, "expires_at": now + timedelta(days=settings.activity_log_days),
        })
    except Exception:  # noqa: BLE001 - the log is best effort
        logger.exception("Could not write activity log entry")
