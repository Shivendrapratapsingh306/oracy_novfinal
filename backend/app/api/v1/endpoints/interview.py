import asyncio
import json
import re
import time
from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone

import numpy as np
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from app.core.config import settings
from app.services.interview_audio import (
    FILLERS, SAMPLE_RATE, AudioAnalysis, AudioFeatures, Word, count_repetitions, find_crutches, pace_band, voice_features,
)
from app.services import interview_store
from app.services.activity import log_event
from app.services.interview_report import build_report

router = APIRouter()
MAX_DURATION_MS = settings.interview_max_minutes * 60 * 1000
BYTES_PER_MS = SAMPLE_RATE * 2 // 1000
WINDOW_MS = 4000
ANSWER_WINDOW_MS = 3000
CONTEXT_BYTES = 500 * BYTES_PER_MS
MAX_SESSIONS = 3
active_sessions = 0


class InterviewStart(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str
    role: str = Field(min_length=1, max_length=120)
    ai_coaching: bool
    answer_turns: bool = False
    # "browser": the browser's speech recognition supplies the words (free servers are too slow for Whisper).
    asr: str = Field(default="server", pattern="^(server|browser)$")


class PresenceCount(BaseModel):
    model_config = ConfigDict(extra="forbid")

    observed: int = Field(ge=0, le=50)
    aligned: int = Field(ge=0, le=50)


class PresenceSample(BaseModel):
    model_config = ConfigDict(extra="forbid")

    framing: PresenceCount
    gaze: PresenceCount
    shoulders: PresenceCount
    head: PresenceCount


class EyeContactCount(BaseModel):
    model_config = ConfigDict(extra="forbid")

    observed: int = Field(ge=0, le=50)
    on_camera: int = Field(ge=0, le=50)
    away_events: int = Field(default=0, ge=0, le=5)


class PostureSample(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    observed: int = Field(ge=0, le=50)
    upright: int = Field(ge=0, le=50)
    slouched: int = Field(default=0, ge=0, le=50)
    lean_in: int = Field(default=0, ge=0, le=50)
    lean_back: int = Field(default=0, ge=0, le=50)
    shoulder_tilt_deg: float = Field(default=0, ge=0, le=90)


class MotionSample(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    observed: int = Field(ge=0, le=50)
    energy: float = Field(default=0, ge=0, le=20)
    fidget_frames: int = Field(default=0, ge=0, le=50)
    hand_to_face_frames: int = Field(default=0, ge=0, le=50)
    nods: int = Field(default=0, ge=0, le=10)
    shakes: int = Field(default=0, ge=0, le=10)
    sway: float = Field(default=0, ge=0, le=20)


class ExpressionSample(BaseModel):
    model_config = ConfigDict(extra="forbid")

    observed: int = Field(ge=0, le=50)
    smile: int = Field(default=0, ge=0, le=50)
    neutral: int = Field(default=0, ge=0, le=50)
    brow_tension: int = Field(default=0, ge=0, le=50)
    lip_press: int = Field(default=0, ge=0, le=50)
    blinks: int = Field(default=0, ge=0, le=10)


class LightingSample(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    face_luma: float = Field(ge=0, le=1)
    backlit: bool = False


class VisualSample(BaseModel):
    """One second of on-device camera measurements (numbers only, never images)."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    type: str
    at_ms: int = Field(ge=0, le=MAX_DURATION_MS + 1000)
    frames: int = Field(ge=1, le=50)
    face_ratio: float = Field(ge=0, le=1)
    centered_ratio: float = Field(ge=0, le=1)
    blink: float = Field(ge=0, le=1)
    brow_raise: float = Field(ge=0, le=1)
    mouth_open: float = Field(ge=0, le=1)
    presence: PresenceSample | None = None
    eye_contact: EyeContactCount | None = None
    gaze_offset_deg: float | None = Field(default=None, ge=0, le=180)
    posture: PostureSample | None = None
    motion: MotionSample | None = None
    expression: ExpressionSample | None = None
    lighting: LightingSample | None = None

    @model_validator(mode="after")
    def counts_match_frames(self):
        if self.presence and any(not 0 <= value.aligned <= value.observed <= self.frames
                                 for _, value in self.presence):
            raise ValueError("Invalid camera presence counts")
        parts = [(self.eye_contact, "on_camera"), (self.posture, "upright"), (self.expression, "smile")]
        if any(part is not None and not (getattr(part, field) <= part.observed <= self.frames) for part, field in parts):
            raise ValueError("Invalid camera counts")
        if self.motion is not None and self.motion.observed > self.frames:
            raise ValueError("Invalid camera counts")
        return self


class TranscriptChunk(BaseModel):
    """A finished phrase recognised by the browser. Times are placed on the audio clock by the server."""

    model_config = ConfigDict(extra="forbid")

    type: str
    text: str = Field(min_length=1, max_length=500)
    dur_ms: int = Field(ge=0, le=30_000)


class Question(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: str
    at_ms: int = Field(ge=0, le=MAX_DURATION_MS)
    text: str = Field(min_length=1, max_length=600)


@dataclass
class AudioWindow:
    pcm: bytes
    start_ms: int
    end_ms: int
    question_index: int | None
    queued_at: float = field(default_factory=time.monotonic)


# After the candidate ends the interview, vocal-tone analysis (a neural model, slow on a small CPU) gets this
# many seconds to catch up; anything still queued is skipped so the report is not held up.
TONE_GRACE_S = 4.0
# Same idea for speech analysis of the last answers (server-side transcription on a small CPU can lag behind).
PROCESSOR_GRACE_S = 20.0


class InterviewSession:
    def __init__(self, socket: WebSocket, answer_turns: bool, browser_asr: bool = False):
        self.socket = socket
        self.answer_turns = answer_turns
        self.browser_asr = browser_asr
        self.chunks: list[tuple[int, int, str]] = []
        self.total_ms = 0
        self.audio = AudioAnalysis()
        self.queue: asyncio.Queue[AudioWindow | None] = asyncio.Queue(maxsize=30)
        self.tone_queue: asyncio.Queue[tuple[AudioWindow, AudioFeatures, dict] | None] = asyncio.Queue(maxsize=30)
        self.visual = []
        self.questions = []
        self.windows = []
        self.duration_ms = 0
        self.skip_tone = False

    async def analyze(self):
        previous: AudioWindow | None = None
        context = b""
        while (audio := await self.queue.get()) is not None:
            if previous is not None and audio.question_index != previous.question_index:
                self.audio.reset_speech()
                context = b""
            if previous is not None and previous.end_ms != audio.start_ms:
                context = b""
                self.audio.previous_words = []
            if self.browser_asr:
                # The browser's last results arrive a moment after the audio: wait only for whatever part of
                # 1.8 s has not already passed since this window was queued (no fixed wait per window at the end).
                wait = 1.8 - (time.monotonic() - audio.queued_at)
                if wait > 0:
                    await asyncio.sleep(wait)
                analysis = self.browser_speech(audio)
            else:
                analysis = await asyncio.to_thread(self.audio.speech, audio.pcm, context, audio.start_ms, audio.end_ms)
            prior_words = list(self.audio.previous_words)
            metrics = self.audio.speech_metrics(analysis, audio.start_ms, audio.end_ms)
            voice = await asyncio.to_thread(voice_features, audio.pcm)
            window = jsonable_encoder({
                "start_ms": audio.start_ms, "end_ms": audio.end_ms, "question_index": audio.question_index,
                "tone": None, "delivery_confidence": None, **metrics, **voice,
                "pace_band": pace_band(metrics["rolling_wpm"]),
                "crutches": find_crutches(analysis.words, prior_words),
                "repetitions": count_repetitions(analysis.words, prior_words),
            })
            self.windows.append(window)
            if not self.answer_turns:
                await self.add_tone(audio, analysis, window)
            await self.socket.send_json({
                "type": "metrics", **window, "speech_available": self.browser_asr or not self.audio.speech_failed,
                "tone_available": not self.audio.tone_failed,
            })
            if self.answer_turns:
                await self.tone_queue.put((audio, analysis, window))
            context = audio.pcm[-CONTEXT_BYTES:]
            previous = audio
        if self.answer_turns:
            await self.tone_queue.put(None)

    def browser_speech(self, audio: AudioWindow) -> AudioFeatures:
        """Words for this window from the phrases the browser recognised (spread evenly over each phrase)."""
        signal = np.frombuffer(audio.pcm, dtype="<i2").astype(np.float32) / 32768
        frames = signal[: signal.size // 320 * 320].reshape(-1, 320)
        rms = np.sqrt(np.mean(frames ** 2, axis=1)) if frames.size else np.zeros(1)
        active = rms[rms >= 0.006]
        words: list[Word] = []
        keep: list[tuple[int, int, str]] = []
        for start, end, text in self.chunks:
            if end < audio.start_ms:
                continue  # before this answer (e.g. the interviewer's voice): drop
            if end >= audio.end_ms:
                keep.append((start, end, text))
                continue
            begin = max(start, audio.start_ms)
            parts = text.split()
            step = max(1, (end - begin) / max(1, len(parts)))
            for index, part in enumerate(parts):
                word_start = round(begin + index * step)
                word_end = min(audio.end_ms, round(begin + (index + 1) * step))
                normalized = re.sub(r"[^a-z]", "", part.lower())
                words.append(Word(text=part, start_ms=word_start, end_ms=max(word_end, word_start + 1),
                                  filler=normalized in FILLERS))
        self.chunks = keep
        if words:
            self.audio.last_word_end = words[-1].end_ms
        return AudioFeatures(
            words,
            level_variation=float(np.std(active) / np.mean(active)) if active.size >= 10 else 0.0,
            clipped_fraction=float(np.mean(np.abs(signal) >= 0.98)) if signal.size else 0.0,
        )

    async def add_tone(self, audio: AudioWindow, analysis: AudioFeatures, window: dict):
        analysis.tone = await asyncio.to_thread(self.audio.vocal_tone, audio.pcm, analysis.words, audio.start_ms)
        window["tone"] = jsonable_encoder(analysis.tone)
        window["delivery_confidence"] = self.audio.delivery_score(analysis)

    async def analyze_tone(self):
        question_index = None
        while (item := await self.tone_queue.get()) is not None:
            audio, analysis, window = item
            if self.skip_tone:
                continue  # report is being built: drain without the slow model
            if audio.question_index != question_index:
                self.audio.reset_tone()
                question_index = audio.question_index
            await self.add_tone(audio, analysis, window)
            if analysis.words or self.audio.tone_failed:
                await self.socket.send_json({
                    "type": "tone", "question_index": question_index, "end_ms": audio.end_ms,
                    "tone": window["tone"], "delivery_confidence": window["delivery_confidence"],
                    "tone_available": not self.audio.tone_failed,
                })

    async def collect(self):
        buffer = bytearray()
        total_bytes = 0
        question_index = None
        answering = not self.answer_turns
        window_bytes = (ANSWER_WINDOW_MS if self.answer_turns else WINDOW_MS) * BYTES_PER_MS

        def take_window(size: int):
            start = total_bytes - len(buffer)
            window = AudioWindow(bytes(buffer[:size]), round(start / BYTES_PER_MS),
                                 round((start + size) / BYTES_PER_MS), question_index)
            del buffer[:size]
            return window

        while total_bytes < MAX_DURATION_MS * BYTES_PER_MS:
            message = await asyncio.wait_for(self.socket.receive(), timeout=30)
            if message["type"] == "websocket.disconnect":
                raise WebSocketDisconnect(message["code"])
            pcm = message.get("bytes")
            if pcm is not None:
                if not 0 < len(pcm) <= 3200 or len(pcm) % 2:
                    raise ValueError("Invalid PCM packet")
                pcm = pcm[:MAX_DURATION_MS * BYTES_PER_MS - total_bytes]
                total_bytes += len(pcm)
                if answering:
                    buffer.extend(pcm)
                    if len(buffer) >= window_bytes:
                        self.queue.put_nowait(take_window(window_bytes))
                continue

            text = message.get("text") or ""
            if len(text) > 1800:
                raise ValueError("Interview control packet too large")
            event = json.loads(text)
            if not isinstance(event, dict):
                raise ValueError("Invalid interview control packet")
            if event.get("type") == "finish":
                break
            if event.get("type") == "vision":
                sample = VisualSample.model_validate(event)
                if (not self.visual or sample.at_ms - self.visual[-1].at_ms >= 400) and len(self.visual) < 750:
                    self.visual.append(sample)
            elif event.get("type") == "transcript" and self.browser_asr:
                chunk = TranscriptChunk.model_validate(event)
                end = max(0, round(total_bytes / BYTES_PER_MS) - 600)  # recognition lags the speech a little
                if len(self.chunks) < 200:
                    self.chunks.append((max(0, end - chunk.dur_ms), end, chunk.text))
            elif event.get("type") == "question" and len(self.questions) < 30:
                question = Question.model_validate(event)
                if self.answer_turns:
                    if buffer:
                        self.queue.put_nowait(take_window(len(buffer)))
                    question.at_ms = round(total_bytes / BYTES_PER_MS)
                    question_index = len(self.questions)
                    answering = False
                if not self.questions or question.at_ms >= self.questions[-1].at_ms:
                    self.questions.append(question)
            elif self.answer_turns and event.get("type") == "pause_answer":
                if buffer:
                    self.queue.put_nowait(take_window(len(buffer)))
                answering = False
            elif self.answer_turns and event.get("type") == "answer" and question_index is not None:
                answering = True

        if buffer:
            await asyncio.wait_for(self.queue.put(take_window(len(buffer))), timeout=30)
        self.duration_ms = round(total_bytes / BYTES_PER_MS)
        await asyncio.wait_for(self.queue.put(None), timeout=30)

    def evidence(self):
        starts = [window["start_ms"] for window in self.windows]
        vision_by_window = defaultdict(list)
        for sample in self.visual:
            vision_by_window[bisect_right(starts, sample.at_ms) - 1].append(sample)

        words_by_window = defaultdict(list)
        for window in self.windows:
            for word in window["words"]:
                target = bisect_right(starts, word["start_ms"]) - 1
                words_by_window[target].append(word)

        evidence = []
        for index, window in enumerate(self.windows):
            start, end = window["start_ms"], window["end_ms"]
            samples = [sample for sample in vision_by_window[index] if sample.at_ms < end]
            words = words_by_window[index]
            frame_count = sum(sample.frames for sample in samples)
            vision = {
                name: round(sum(getattr(sample, name) * sample.frames for sample in samples) / frame_count, 3)
                for name in ("face_ratio", "centered_ratio", "blink", "brow_raise", "mouth_open")
            } if frame_count else None
            if vision is not None:
                vision["frames"] = frame_count
                vision["face_frames"] = round(sum(sample.face_ratio * sample.frames for sample in samples))
                vision["presence"] = {
                    name: {
                        field: sum(getattr(getattr(sample.presence, name), field) for sample in samples if sample.presence)
                        for field in ("observed", "aligned")
                    }
                    for name in ("framing", "gaze", "shoulders", "head")
                }
                vision.update(body_evidence(samples))
            questions = [question.text for i, question in enumerate(self.questions)
                         if question.at_ms < end and
                         (i + 1 == len(self.questions) or self.questions[i + 1].at_ms > start)]
            evidence.append({
                "id": index, "start_ms": start, "end_ms": end, "questions": questions,
                "question_index": window["question_index"],
                "text": " ".join(word["text"] for word in words),
                "word_count": len(words) - sum(word["filler"] for word in words),
                "fillers": [word for word in words if word["filler"]],
                "rolling_wpm": window["rolling_wpm"], "tone": window["tone"],
                "rolling_pauses": window["rolling_pauses"], "pause_count": window["pause_count"], "grammar": window["grammar"],
                "delivery_confidence": window["delivery_confidence"], "vision": vision,
                "pitch": window.get("pitch"), "volume_dbfs": window.get("volume_dbfs"),
                "pace_band": window.get("pace_band"), "crutches": window.get("crutches", []),
                "repetitions": window.get("repetitions", 0),
            })
        return evidence


def _sum(samples, part: str, field: str):
    return sum(getattr(getattr(sample, part), field) for sample in samples if getattr(sample, part) is not None)


def body_evidence(samples: list[VisualSample]) -> dict:
    """Adds up the per-second body-language counts for one evidence window."""
    result = {}
    if any(sample.eye_contact for sample in samples):
        result["eye_contact"] = {field: _sum(samples, "eye_contact", field) for field in ("observed", "on_camera", "away_events")}
    if any(sample.posture for sample in samples):
        result["posture"] = {field: _sum(samples, "posture", field)
                             for field in ("observed", "upright", "slouched", "lean_in", "lean_back")}
        tilts = [sample.posture.shoulder_tilt_deg for sample in samples if sample.posture and sample.posture.observed]
        result["posture"]["shoulder_tilt_deg"] = round(sum(tilts) / len(tilts), 1) if tilts else None
    if any(sample.motion for sample in samples):
        moving = [sample.motion for sample in samples if sample.motion and sample.motion.observed]
        result["motion"] = {field: _sum(samples, "motion", field)
                            for field in ("observed", "fidget_frames", "hand_to_face_frames", "nods", "shakes")}
        result["motion"]["energy"] = round(sum(m.energy for m in moving) / len(moving), 2) if moving else None
        result["motion"]["seconds"] = len(moving)
    if any(sample.expression for sample in samples):
        result["expression"] = {field: _sum(samples, "expression", field)
                                for field in ("observed", "smile", "neutral", "brow_tension", "lip_press", "blinks")}
    lit = [sample.lighting for sample in samples if sample.lighting]
    if lit:
        result["lighting"] = {"face_luma": round(sum(item.face_luma for item in lit) / len(lit), 2),
                              "backlit_seconds": sum(item.backlit for item in lit), "seconds": len(lit)}
    offsets = [sample.gaze_offset_deg for sample in samples if sample.gaze_offset_deg is not None]
    if offsets:
        result["gaze_offset_deg"] = round(sum(offsets) / len(offsets), 1)
    return result


@router.websocket("/interviews/live")
async def live_interview(socket: WebSocket):
    global active_sessions
    if not settings.origin_allowed(socket.headers.get("origin")):
        await socket.close(code=1008)
        return
    if active_sessions >= MAX_SESSIONS:
        await socket.close(code=1013)
        return
    record = await interview_store.redeem_ticket(socket.query_params.get("ticket"))
    if record is None or record["status"] != "created":
        # Missing, reused or expired ticket: sign-in is required to start an interview.
        await socket.close(code=1008)
        return

    active_sessions += 1
    processor = None
    reader = None
    tone_processor = None
    try:
        await socket.accept()
        initial = await asyncio.wait_for(socket.receive_text(), timeout=10)
        if len(initial) > 1000:
            raise ValueError("Invalid interview start")
        start = InterviewStart.model_validate_json(initial)
        if start.type != "start":
            raise ValueError("Expected interview start")
        session = InterviewSession(socket, start.answer_turns, start.asr == "browser")
        await interview_store.update_session(record["_id"], record["user_id"], {"status": "live"})
        await socket.send_json({"type": "ready", "session_id": record["_id"]})
        processor = asyncio.create_task(session.analyze())
        reader = asyncio.create_task(session.collect())
        tasks = {processor, reader}
        if start.answer_turns:
            tone_processor = asyncio.create_task(session.analyze_tone())
        # Wait until the candidate ends the interview (the reader stops); an error in either task stops at once.
        while not reader.done():
            done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                if not task.cancelled() and task.exception() is not None:
                    raise task.exception()
            if processor.done():
                await reader
        reader.result()
        # Speech analysis gets a time budget to finish the last answers; after that the report is built from what is done.
        try:
            await asyncio.wait_for(asyncio.shield(processor), timeout=PROCESSOR_GRACE_S)
        except asyncio.TimeoutError:
            processor.cancel()
        # Tone gets a short grace period, then the rest of its queue is skipped.
        if tone_processor is not None and not tone_processor.done():
            try:
                await asyncio.wait_for(asyncio.shield(tone_processor), timeout=TONE_GRACE_S)
            except asyncio.TimeoutError:
                session.skip_tone = True
                try:
                    await asyncio.wait_for(asyncio.shield(tone_processor), timeout=3)
                except asyncio.TimeoutError:
                    tone_processor.cancel()
        evidence = session.evidence()
        questions = [question.text for question in session.questions]
        report = await asyncio.to_thread(build_report, record["role"], evidence, record["ai_coaching"] or start.ai_coaching,
                                         questions, session.duration_ms)
        await interview_store.update_session(record["_id"], record["user_id"], {
            "status": "complete", "ended_at": datetime.now(timezone.utc), "duration_ms": session.duration_ms,
            "questions": [question.model_dump() for question in session.questions],
            "evidence": jsonable_encoder(evidence), "report": report,
        })
        await log_event("interview_completed", record["user_id"], None, {
            "session_id": record["_id"], "role": record["role"], "duration_ms": session.duration_ms,
            "overall": (report.get("stats") or {}).get("overall") if isinstance(report, dict) else None})
        await socket.send_json({**report, "session_id": record["_id"]})
        await socket.close(code=1000)
    except WebSocketDisconnect:
        pass
    except (ValueError, ValidationError, asyncio.QueueFull, TimeoutError) as exc:
        busy = isinstance(exc, (asyncio.QueueFull, TimeoutError))
        await socket.send_json({"type": "error", "message": (
            "The analysis queue is busy or the connection timed out. Please start a new session."
            if busy else "The interview stream could not be processed."
        )})
        await socket.close(code=1013 if busy else 1008)
    finally:
        tasks = [task for task in (reader, processor, tone_processor) if task is not None]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        active_sessions -= 1
        if record["status"] == "created":
            current = await interview_store.get_session(record["_id"], record["user_id"])
            if current and current["status"] == "live":
                await interview_store.update_session(record["_id"], record["user_id"], {"status": "abandoned"})
                await log_event("interview_abandoned", record["user_id"], None, {"session_id": record["_id"], "role": record["role"]})
