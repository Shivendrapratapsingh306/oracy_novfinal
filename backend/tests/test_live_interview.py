from threading import Event
from unittest.mock import Mock

from app.api.v1.endpoints import interview
from app.core.config import settings
from app.services.interview_audio import AudioFeatures, Tone, Word
from app.services.interview_grammar import find_grammar_suggestions
from app.services.interview_report import CoachingMoment, CoachingReport
from tests.conftest import make_user


def live_url(client, role):
    """Signs a user in and returns the one-time interview WebSocket URL (tickets are now required)."""
    headers = make_user(client)
    created = client.post("/api/v1/interviews/sessions", json={"role": role}, headers=headers).json()
    return f"/api/v1/interviews/live?ticket={created['ws_ticket']}"


def test_live_interview_aligns_audio_camera_and_report(monkeypatch, client):
    monkeypatch.setattr(settings, "cors_allowed_origins", "http://localhost:3000")

    def speech(self, pcm, context, start, end):
        assert end - start == len(pcm) // interview.BYTES_PER_MS
        if start:
            assert len(context) == interview.CONTEXT_BYTES
            return AudioFeatures([Word(text="uh", start_ms=3950, end_ms=4050, filler=True)])
        return AudioFeatures([
            Word(text="Um", start_ms=200, end_ms=350, filler=True),
            Word(text="I", start_ms=500, end_ms=650, filler=False),
            Word(text="tested", start_ms=800, end_ms=1250, filler=False),
        ], level_variation=0.2)

    def report(role, evidence):
        assert role == "Software Developer"
        first, second = evidence
        assert first["text"] == "Um I tested uh"
        assert [word["start_ms"] for word in first["fillers"]] == [200, 3950]
        assert first["vision"]["face_ratio"] == 0.75
        assert first["questions"] == ["What did you test?"]
        assert second["questions"] == ["How did you verify the result?"]
        assert second["text"] == ""
        assert second["vision"] is None
        return CoachingReport(summary="Practice the pause.", moments=[CoachingMoment(
            evidence_id=0, observation="Filler at the start.", next_step="Pause before speaking.",
        )])

    monkeypatch.setattr(interview.AudioAnalysis, "speech", speech)
    monkeypatch.setattr(interview.AudioAnalysis, "vocal_tone", lambda self, pcm, words, start: Tone(label="neutral", probability=0.8) if start == 0 else None)
    monkeypatch.setattr("app.services.interview_report.generate_report", report)

    with client.websocket_connect(live_url(client, "Software Developer"), headers={"origin": "http://localhost:3000"}) as ws:
        ws.send_json({"type": "start", "role": "Software Developer", "ai_coaching": True})
        assert ws.receive_json()["type"] == "ready"
        ws.send_json({"type": "question", "at_ms": 0, "text": "What did you test?"})
        ws.send_json({"type": "vision", "at_ms": 500, "frames": 30, "face_ratio": 0.75,
                      "centered_ratio": 0.5, "blink": 0.2, "mouth_open": 0.1, "brow_raise": 0.1,
                      "presence": {"framing": {"observed": 20, "aligned": 15}, "gaze": {"observed": 13, "aligned": 12},
                                   "shoulders": {"observed": 17, "aligned": 17}, "head": {"observed": 20, "aligned": 19}}})
        for _ in range(40):
            ws.send_bytes(bytes(3200))
        first = ws.receive_json()
        assert first["type"] == "metrics"
        assert first["fillers"] == 1
        assert first["delivery_confidence"] is not None

        ws.send_json({"type": "question", "at_ms": 4000, "text": "How did you verify the result?"})
        ws.send_bytes(bytes(3200))
        ws.send_json({"type": "finish"})
        final = ws.receive_json()
        assert (final["start_ms"], final["end_ms"]) == (4000, 4100)
        assert final["delivery_confidence"] is None
        result = ws.receive_json()
        assert result["source"] == "llm"
        assert (result["moments"][0]["start_ms"], result["moments"][0]["end_ms"]) == (0, 4000)
        stats = result["stats"]
        assert stats["camera"]["score"] == 64
        assert stats["camera"]["signals"]["gaze"] == {"observed_frames": 13, "percent": None}
        assert stats["duration_ms"] == 4100 and stats["answered"] == 1
        assert stats["speech"]["fillers"] == 2 and stats["speech"]["score"] is None


def test_interview_report_without_consent_skips_provider(monkeypatch):
    unexpected_provider = Mock(side_effect=AssertionError("No external provider should be called"))
    monkeypatch.setattr("app.services.interview_report.generate_report", unexpected_provider)
    evidence = [{"id": 0, "start_ms": 0, "end_ms": 1200, "text": "Um, yes.", "vision": None,
                 "fillers": [{"text": "Um", "start_ms": 300, "end_ms": 400}]}]
    report = interview.build_report("Developer", evidence, False)
    assert report["source"] == "measurements"
    assert report["moments"][0]["observation"] == "Filler words detected: Um."
    unexpected_provider.assert_not_called()


def test_spoken_interview_analyzes_only_answer_audio_and_streams_feedback_before_tone(monkeypatch, client):
    monkeypatch.setattr(settings, "cors_allowed_origins", "http://localhost:3000")
    allow_tone = Event()

    def speech(self, pcm, context, start, end):
        assert pcm.startswith(b"\x01\x00")
        assert not context
        if start > 1000:
            return AudioFeatures([Word(text="We", start_ms=start, end_ms=start + 80, filler=False)])
        return AudioFeatures([
            Word(text="Um,", start_ms=start + 50, end_ms=start + 100, filler=True),
            Word(text="She", start_ms=start + 180, end_ms=start + 250, filler=False),
            Word(text="don't", start_ms=start + 280, end_ms=start + 350, filler=False),
            Word(text="know", start_ms=start + 1300, end_ms=start + 1500, filler=False),
        ])

    def tone(self, pcm, words, start):
        assert allow_tone.wait(timeout=5)
        return Tone(label="neutral", probability=0.8)

    monkeypatch.setattr(interview.AudioAnalysis, "speech", speech)
    monkeypatch.setattr(interview.AudioAnalysis, "vocal_tone", tone)
    with client.websocket_connect(live_url(client, "Developer"), headers={"origin": "http://localhost:3000"}) as ws:
        ws.send_json({"type": "start", "role": "Developer", "ai_coaching": False, "answer_turns": True})
        assert ws.receive_json()["type"] == "ready"
        ws.send_json({"type": "question", "text": "First question?", "at_ms": 0})
        ws.send_bytes(bytes(3200))
        ws.send_json({"type": "answer"})
        for _ in range(30):
            ws.send_bytes(b"\x01\x00" * 1600)
        metrics = ws.receive_json()
        assert (metrics["type"], metrics["question_index"], metrics["start_ms"], metrics["end_ms"]) == ("metrics", 0, 100, 3100)
        assert metrics["grammar"][0]["suggestion"] == "She doesn't"
        assert metrics["fillers"] == metrics["rolling_pauses"] == 1
        allow_tone.set()
        first_tone = ws.receive_json()
        assert first_tone["type"] == "tone" and first_tone["tone"]["label"] == "neutral"

        ws.send_json({"type": "question", "text": "Second question?", "at_ms": 3000})
        ws.send_bytes(bytes(3200))
        ws.send_json({"type": "answer"})
        ws.send_bytes(b"\x01\x00" * 1600)
        ws.send_json({"type": "finish"})
        tail = ws.receive_json()
        assert (tail["question_index"], tail["start_ms"], tail["end_ms"]) == (1, 3200, 3300)
        assert not tail["grammar"] and tail["fillers"] == 0
        assert ws.receive_json()["type"] == "tone"
        assert ws.receive_json()["type"] == "report"


def test_grammar_uses_prior_words_without_flagging_valid_inverted_questions():
    def transcript(*tokens):
        return [Word(text=text, start_ms=index * 100, end_ms=index * 100 + 70, filler=False)
                for index, text in enumerate(tokens)]

    assert not find_grammar_suggestions(transcript("Does", "she", "have", "it?"), 2)
    corrections = find_grammar_suggestions(transcript("Did", "you", "went"), 2)
    assert [item.suggestion for item in corrections] == ["Did you go"]
    assert not find_grammar_suggestions(transcript("She.", "Have"), 1)
