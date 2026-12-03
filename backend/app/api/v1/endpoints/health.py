from fastapi import APIRouter

from app.core.database import ping

router = APIRouter()


@router.get("/health")
async def health() -> dict[str, str]:
    """Liveness check plus a quick MongoDB ping. Does not check the ML models."""
    return {"status": "ok", "database": "ok" if await ping() else "unavailable"}
