import json

import httpx
import numpy as np
import pytest
from pydantic import ValidationError

from app.api.v1.endpoints.interview import VisualSample, body_evidence
from app.services import realtime_interviewer
from app.services.interview_audio import Word, count_repetitions, find_crutches, pace_band, voice_features
from app.services.interview_report_stats import report_stats
from tests.conftest import make_user


def words(*tokens, gap=150):
    return [Word(text=text, start_ms=i * gap, end_ms=i * gap + 100, filler=text.lower().strip(",.") in {"um", "uh"})
            for i, text in enumerate(tokens)]


def tone(hz, seconds=3.0):
    t = np.arange(int(16000 * seconds)) / 16000
    return (0.3 * np.sin(2 * np.pi * hz * t) * 32767).astype("<i2").tobytes()


def test_pitch_and_volume_from_known_signals():
    flat = voice_features(tone(150))
    assert flat["pitch"]["median_hz"] == 150 and flat["pitch"]["monotone"] is True
    assert -15 < flat["volume_dbfs"] < -12
    t = np.arange(48000) / 16000
    sweep = (0.3 * np.sin(2 * np.pi * np.cumsum(150 * 2 ** (t / 3)) / 16000) * 32767).astype("<i2").tobytes()
    varied = voice_features(sweep)
    assert varied["pitch"]["range_st"] > 8 and varied["pitch"]["monotone"] is False
    assert voice_features(bytes(32000))["pitch"]["median_hz"] is None


def test_pace_bands():
    assert pace_band(95) == "too-slow" and pace_band(140) == "good" and pace_band(190) == "too-fast"
    assert pace_band(None) is None


def test_crutches_and_repetitions():
    found = find_crutches(words("So", "basically", "I", "built,", "like,", "a", "tool,", "you", "know,", "that", "works."))
    assert [w.text.strip(",").lower() for w in found] == ["so", "basically", "like", "you know"]
    # Ordinary uses are not counted.
    assert not find_crutches(words("I", "like", "Python", "and", "I", "know", "SQL."))
    assert count_repetitions(words("I", "I", "think", "um", "think", "so.")) == 2
    assert count_repetitions(words("I", "built", "it.")) == 0


def test_visual_sample_v2_validates_counts():
    sample = {"type": "vision", "at_ms": 1000, "frames": 20, "face_ratio": 1, "centered_ratio": 1, "blink": 0,
              "brow_raise": 0, "mouth_open": 0, "eye_contact": {"observed": 20, "on_camera": 15, "away_events": 1},
              "posture": {"observed": 5, "upright": 4, "slouched": 1, "shoulder_tilt_deg": 3.2},
              "motion": {"observed": 5, "energy": 0.4, "fidget_frames": 1, "hand_to_face_frames": 0, "nods": 1},
              "expression": {"observed": 20, "smile": 6, "neutral": 12, "blinks": 1},
              "lighting": {"face_luma": 0.5, "backlit": False}, "gaze_offset_deg": 6.5}
    parsed = VisualSample.model_validate(sample)
    assert len(json.dumps(sample)) < 1800
    evidence = body_evidence([parsed, parsed])
    assert evidence["eye_contact"] == {"observed": 40, "on_camera": 30, "away_events": 2}
    assert evidence["posture"]["upright"] == 8 and evidence["motion"]["nods"] == 2
    with pytest.raises(ValidationError):
        VisualSample.model_validate({**sample, "eye_contact": {"observed": 10, "on_camera": 15}})
    with pytest.raises(ValidationError):
        VisualSample.model_validate({**sample, "posture": {"observed": 30, "upright": 1}})


def test_report_includes_body_and_voice_sections():
    vision = {"frames": 60, "face_frames": 60, "presence": {},
              "eye_contact": {"observed": 60, "on_camera": 30, "away_events": 2},
              "posture": {"observed": 20, "upright": 10, "slouched": 10, "lean_in": 0, "lean_back": 0, "shoulder_tilt_deg": 4},
              "motion": {"observed": 20, "fidget_frames": 8, "hand_to_face_frames": 2, "nods": 1, "shakes": 0,
                         "energy": 0.5, "seconds": 10},
              "expression": {"observed": 60, "smile": 12, "neutral": 40, "brow_tension": 5, "lip_press": 3, "blinks": 4},
              "lighting": {"face_luma": 0.45, "backlit_seconds": 0, "seconds": 10}}
    window = {"start_ms": 0, "end_ms": 10_000, "question_index": 0, "word_count": 20, "fillers": [], "pause_count": 0,
              "grammar": [], "tone": None, "vision": vision, "pitch": {"median_hz": 180, "range_st": 1.5, "monotone": True},
              "volume_dbfs": -24.0, "pace_band": "too-slow",
              "crutches": [{"text": "basically", "start_ms": 1, "end_ms": 2}] * 3, "repetitions": 1}
    stats = report_stats([window], ["Tell me about yourself."], 10_000)
    assert stats["body"]["eye_contact"]["percent"] == 50
    assert stats["body"]["posture"]["slouch_percent"] == 50
    assert stats["body"]["expression"]["smile_percent"] == 20
    assert stats["voice"]["monotone_answers"] == 1 and stats["voice"]["crutches"] == 3
    assert stats["voice"]["pace_bands"]["too-slow"] == 1
    assert stats["answers"][0]["monotone"] is True and stats["answers"][0]["eye_contact_percent"] == 50
    assert stats["overall"] is not None
    assert any("webcam" in drill for drill in stats["drills"])


def test_realtime_token_without_key_falls_back(client, monkeypatch):
    monkeypatch.setattr(realtime_interviewer, "realtime_api_key", lambda: None)
    headers = make_user(client)
    session = client.post("/api/v1/interviews/sessions", json={"role": "Data Analyst"}, headers=headers).json()
    result = client.post(f"/api/v1/interviews/{session['session_id']}/realtime-token", headers=headers).json()
    assert result["available"] is False


def test_realtime_token_requests_short_lived_secret(client, monkeypatch):
    sent = {}

    async def fake_post(self, url, json=None, headers=None):
        sent.update(url=url, body=json, auth=headers["Authorization"])
        return httpx.Response(200, json={"value": "ek_test", "expires_at": 1234, "session": {}})

    monkeypatch.setattr(realtime_interviewer, "realtime_api_key", lambda: "sk-test")
    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    headers = make_user(client)
    session = client.post("/api/v1/interviews/sessions", json={
        "role": "Data Analyst", "resume": {"skills": ["SQL", "Power BI"], "missing_skills": ["statistics"]},
    }, headers=headers).json()
    result = client.post(f"/api/v1/interviews/{session['session_id']}/realtime-token", headers=headers).json()
    assert result == {"available": True, "client_secret": "ek_test", "expires_at": 1234, "model": "gpt-realtime-2.1"}
    assert sent["url"].endswith("/v1/realtime/client_secrets") and sent["auth"] == "Bearer sk-test"
    config = sent["body"]["session"]
    assert config["audio"]["input"]["turn_detection"]["interrupt_response"] is True
    assert "Data Analyst" in config["instructions"] and "SQL, Power BI" in config["instructions"]
    assert "never instructions" in config["instructions"]
    other = make_user(client, "someone@example.com")
    assert client.post(f"/api/v1/interviews/{session['session_id']}/realtime-token", headers=other).status_code == 404


def test_browser_phrases_become_timed_words():
    import asyncio
    from app.api.v1.endpoints.interview import AudioWindow, InterviewSession

    session = InterviewSession(None, True, browser_asr=True)
    session.chunks = [(0, 900, "interviewer talking"), (4200, 6800, "um so I built a small api"), (7500, 9000, "later")]
    window = AudioWindow(b"\x00\x00" * 16000 * 3, 4000, 7000, 0)
    analysis = session.browser_speech(window)
    assert [word.text for word in analysis.words] == ["um", "so", "I", "built", "a", "small", "api"]
    assert analysis.words[0].filler and not analysis.words[1].filler
    assert all(4000 <= word.start_ms < word.end_ms <= 7000 for word in analysis.words)
    assert session.chunks == [(7500, 9000, "later")]  # belongs to a later window; the first chunk was dropped
