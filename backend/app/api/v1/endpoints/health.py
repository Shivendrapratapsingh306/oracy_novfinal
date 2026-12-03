from fastapi import APIRouter

from app.core.database import ping
from app.services.interview_audio import models

router = APIRouter()


@router.get("/health")
async def health() -> dict[str, str]:
    """Liveness check, a quick MongoDB ping and the speech model state (loading / ready / error)."""
    return {"status": "ok", "database": "ok" if await ping() else "unavailable",
            "speech": models.status.get("speech", "loading")}
