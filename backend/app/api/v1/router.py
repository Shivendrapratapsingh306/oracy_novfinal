
from fastapi import APIRouter
from app.api.v1.endpoints import health, auth, interview, interview_sessions, resume, quiz_rooms

api_router = APIRouter()
api_router.include_router(interview.router, tags=["interviews"])
api_router.include_router(interview_sessions.router, tags=["interviews"])
api_router.include_router(quiz_rooms.router, tags=["quiz"])

api_router.include_router(health.router, tags=["health"])
api_router.include_router(
    auth.router,
    prefix="/auth",
    tags=["auth"],
)
api_router.include_router(
    resume.router,
    prefix="/resumes",
    tags=["resumes"],
)
