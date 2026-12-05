from datetime import datetime
from typing import Literal

import asyncio

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field

from app.core.security import get_current_user
from app.services import interview_store
from app.services.activity import log_event
from app.services.proctoring import PENALTY, integrity_score
from app.services.answer_evaluator import LLMConfigurationError, evaluate_answer, evaluation_available
from app.services.realtime_interviewer import RealtimeUnavailable, create_client_secret

router = APIRouter()


class ResumeContext(BaseModel):
    """Optional resume analysis the interviewer uses to personalise questions."""

    model_config = ConfigDict(extra="ignore")

    skills: list[str] = Field(default_factory=list, max_length=60)
    missing_skills: list[str] = Field(default_factory=list, max_length=40)
    projects: list[str] = Field(default_factory=list, max_length=12)
    experience: list[str] = Field(default_factory=list, max_length=12)


class SessionCreate(BaseModel):
    role: str = Field(min_length=1, max_length=120)
    ai_coaching: bool = False
    resume: ResumeContext | None = None


class SessionCreated(BaseModel):
    session_id: str
    ws_ticket: str
    expires_in: int


class TranscriptTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    speaker: Literal["interviewer", "candidate"]
    text: str = Field(max_length=4000)
    at_ms: int = Field(ge=0, le=4 * 60 * 60 * 1000)


class TranscriptUpload(BaseModel):
    turns: list[TranscriptTurn] = Field(max_length=400)
    interviewer: Literal["realtime", "offline"] = "offline"


class Swatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(max_length=40)
    hex: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class ProctorEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    at_ms: int = Field(ge=0, le=4 * 60 * 60 * 1000)
    code: str = Field(max_length=40)
    reason: str = Field(max_length=200)
    # Small JPEG taken at the warning (evidence for the reviewer); only data URLs of JPEG images are accepted.
    snapshot: str | None = Field(default=None, max_length=40000, pattern=r"^data:image/jpeg;base64,[A-Za-z0-9+/=]+$")


class ProctoringLog(BaseModel):
    model_config = ConfigDict(extra="forbid")

    events: list[ProctorEvent] = Field(default_factory=list, max_length=50)
    terminated: bool = False
    max_warnings: int = Field(default=3, ge=1, le=10)
    voice_checked: bool = False
    single_screen: bool = True


class AnswerMark(BaseModel):
    """One answer's NLP marks, saved so the report, the PDF and the admin panel can show them later."""

    model_config = ConfigDict(extra="ignore")

    q: str = Field(max_length=600)
    kind: Literal["technical", "behavioural"]
    topic: str = Field(default="", max_length=80)
    score: int = Field(ge=0, le=10)
    verdict: str = Field(default="", max_length=40)
    criteria: dict[str, int] = Field(default_factory=dict, max_length=8)
    correct: str = Field(default="", max_length=600)
    missing: str = Field(default="", max_length=600)


class AnswerMarks(BaseModel):
    answers: list[AnswerMark] = Field(max_length=30)


class AttireCheck(BaseModel):
    """Colour summary from the on-device camera check (no image)."""

    model_config = ConfigDict(extra="forbid")

    verdict: Literal["works", "could-improve", "skipped", "poor-lighting"]
    reason: str = Field(default="", max_length=300)
    undertone: Literal["warm", "cool", "neutral"] | None = None
    depth: Literal["light", "medium", "tan", "deep"] | None = None
    garment_hex: list[str] = Field(default_factory=list, max_length=3)
    shirts: list[Swatch] = Field(default_factory=list, max_length=6)
    blazers: list[Swatch] = Field(default_factory=list, max_length=6)


def _clean_list(items: list[str], limit: int = 120) -> list[str]:
    return [item.strip()[:limit] for item in items if item and item.strip()]


def _summary(doc: dict) -> dict:
    stats = (doc.get("report") or {}).get("stats") or {}
    return {
        "id": doc["_id"], "role": doc["role"], "status": doc["status"],
        "started_at": doc["started_at"], "ended_at": doc.get("ended_at"),
        "duration_ms": doc.get("duration_ms", 0), "interviewer": doc.get("interviewer", "offline"),
        "overall": stats.get("overall"),
        "camera_score": (stats.get("camera") or {}).get("score"),
        "speech_score": (stats.get("speech") or {}).get("score"),
        "wpm": (stats.get("speech") or {}).get("wpm"),
        "fillers_per_100_words": (stats.get("speech") or {}).get("fillers_per_100_words"),
        "eye_contact_percent": ((stats.get("body") or {}).get("eye_contact") or {}).get("percent"),
        "questions": len(doc.get("questions", [])),
    }


@router.post("/interviews/sessions", response_model=SessionCreated, status_code=status.HTTP_201_CREATED)
async def create_session(payload: SessionCreate, user: dict = Depends(get_current_user)):
    context = None
    if payload.resume:
        context = {
            "skills": _clean_list(payload.resume.skills, 60),
            "missing_skills": _clean_list(payload.resume.missing_skills, 60),
            "projects": _clean_list(payload.resume.projects, 300),
            "experience": _clean_list(payload.resume.experience, 300),
        }
    session, ticket = await interview_store.create_session(user["_id"], payload.role.strip(), payload.ai_coaching, context)
    await log_event("interview_started", user["_id"], user.get("email"), {"session_id": session["_id"], "role": session["role"]})
    return SessionCreated(session_id=session["_id"], ws_ticket=ticket,
                          expires_in=int(interview_store.TICKET_TTL.total_seconds()))


@router.get("/interviews")
async def list_sessions(user: dict = Depends(get_current_user)):
    return {"sessions": [_summary(doc) for doc in await interview_store.list_sessions(user["_id"])]}


@router.get("/interviews/{session_id}")
async def get_session(session_id: str, user: dict = Depends(get_current_user)):
    doc = await interview_store.get_session(session_id, user["_id"])
    if doc is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    return {**_summary(doc), "questions": doc.get("questions", []), "transcript": doc.get("transcript", []),
            "report": doc.get("report"), "attire": doc.get("attire"), "proctoring": doc.get("proctoring"),
            "answers": doc.get("answers", [])}


@router.post("/interviews/{session_id}/transcript", status_code=status.HTTP_204_NO_CONTENT)
async def save_transcript(session_id: str, payload: TranscriptUpload, user: dict = Depends(get_current_user)):
    if await interview_store.get_session(session_id, user["_id"]) is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    turns = [turn.model_dump() for turn in payload.turns if turn.text.strip()]
    await interview_store.update_session(session_id, user["_id"], {"transcript": turns, "interviewer": payload.interviewer})


@router.post("/interviews/{session_id}/attire", status_code=status.HTTP_204_NO_CONTENT)
async def save_attire(session_id: str, payload: AttireCheck, user: dict = Depends(get_current_user)):
    if await interview_store.get_session(session_id, user["_id"]) is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    await interview_store.update_session(session_id, user["_id"], {"attire": payload.model_dump()})




@router.post("/interviews/{session_id}/answers", status_code=status.HTTP_204_NO_CONTENT)
async def save_answers(session_id: str, payload: AnswerMarks, user: dict = Depends(get_current_user)):
    if await interview_store.get_session(session_id, user["_id"]) is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    await interview_store.update_session(session_id, user["_id"], {"answers": [a.model_dump() for a in payload.answers]})


@router.post("/interviews/{session_id}/proctoring", status_code=status.HTTP_204_NO_CONTENT)
async def save_proctoring(session_id: str, payload: ProctoringLog, user: dict = Depends(get_current_user)):
    """Stores the proctoring warnings and an integrity score worked out here, not trusted from the browser."""
    if await interview_store.get_session(session_id, user["_id"]) is None:
        raise HTTPException(status_code=404, detail="Interview not found.")
    events = [{**event.model_dump(), "code": event.code if event.code in PENALTY else "other"} for event in payload.events]
    record = {**payload.model_dump(), "events": events,
              "integrity": integrity_score([event["code"] for event in events], payload.terminated)}
    await interview_store.update_session(session_id, user["_id"], {"proctoring": record})
    await log_event("proctoring_saved", user["_id"], user.get("email"), {
        "session_id": session_id, "warnings": len(events), "terminated": payload.terminated,
        "integrity": record["integrity"]["score"]})


@router.post("/interviews/{session_id}/realtime-token")
async def realtime_token(session_id: str, user: dict = Depends(get_current_user)):
    """Short-lived key for the browser's WebRTC call to the AI interviewer. The real API key never leaves the server."""
    doc = await interview_store.get_session(session_id, user["_id"])
    if doc is None or doc["status"] not in {"created", "live"}:
        raise HTTPException(status_code=404, detail="Interview not found.")
    try:
        secret = await create_client_secret(doc["role"], doc.get("context"))
    except RealtimeUnavailable as exc:
        return {"available": False, "reason": str(exc)}
    await interview_store.update_session(session_id, user["_id"], {"interviewer": "realtime"})
    return {"available": True, **secret}


MAX_EVALUATIONS = 30


class AnswerToEvaluate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=1, max_length=600)
    answer: str = Field(min_length=1, max_length=4000)
    kind: Literal["technical", "behavioural"] = "behavioural"
    topic: str | None = Field(default=None, max_length=60)
    reference: str | None = Field(default=None, max_length=900)


@router.post("/interviews/{session_id}/evaluate")
async def evaluate(session_id: str, payload: AnswerToEvaluate, user: dict = Depends(get_current_user)):
    """Instant AI feedback on one answer. Returns available=false (not an error) when no LLM key is set."""
    doc = await interview_store.get_session(session_id, user["_id"])
    if doc is None or doc["status"] not in {"created", "live"}:
        raise HTTPException(status_code=404, detail="Interview not found.")
    if not evaluation_available():
        return {"available": False, "reason": "AI feedback is not switched on for this server."}
    used = int(doc.get("evaluation_count", 0))
    if used >= MAX_EVALUATIONS:
        return {"available": False, "reason": "Feedback limit for this interview reached."}
    await interview_store.update_session(session_id, user["_id"], {"evaluation_count": used + 1})
    try:
        result = await asyncio.to_thread(evaluate_answer, payload.question, payload.answer, payload.kind, payload.topic, doc["role"], payload.reference)
    except (LLMConfigurationError, RuntimeError) as exc:
        return {"available": False, "reason": str(exc)[:200]}
    return {"available": True, **result}
