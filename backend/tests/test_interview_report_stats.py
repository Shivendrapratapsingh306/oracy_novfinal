from app.services.interview_report_stats import report_stats


def test_report_uses_answer_audio_and_weighted_camera_evidence():
    questions = ["Describe your project.", "How did you measure the outcome?", "What would you change?"]
    grammar = {"start_ms": 10_000, "end_ms": 10_300, "original": "they is", "suggestion": "they are",
               "explanation": "Match the verb to its subject."}
    windows = [
        {"start_ms": 5000, "end_ms": 15_000, "question_index": 0, "word_count": 20,
         "fillers": [{"text": "Um,"}, {"text": "um."}], "pause_count": 1, "grammar": [grammar],
         "tone": {"label": "neutral"}, "vision": {"frames": 30, "face_frames": 30, "presence": {
             "framing": {"observed": 30, "aligned": 27}, "gaze": {"observed": 10, "aligned": 10},
         }}},
        {"start_ms": 20_000, "end_ms": 30_000, "question_index": 1, "word_count": 28, "pause_count": 2,
         "tone": {"label": "upbeat"}, "vision": {"frames": 60, "face_frames": 42, "presence": {
             "framing": {"observed": 40, "aligned": 33}, "gaze": {"observed": 30, "aligned": 20},
         }}},
    ]
    stats = report_stats(windows, questions, 32_000)
    assert stats["camera"]["face_visible_percent"] == 80
    assert stats["camera"]["signals"]["gaze"]["percent"] == 75
    assert stats["camera"]["score"] == 64
    speech = stats["speech"]
    assert speech["wpm"] == 144 and speech["answer_ms"] == 20_000
    assert speech["words"] == 48 and speech["fillers_per_100_words"] == 4.0
    assert speech["top_fillers"] == [{"word": "um", "count": 2}]
    assert speech["pauses"] == 3 and speech["score"] == 91
    assert speech["grammar_examples"] == [grammar]
    assert stats["duration_ms"] == 32_000 and stats["answered"] == 2
    assert stats["answers"][1]["tone"] == "upbeat" and stats["answers"][2]["wpm"] is None


def test_report_does_not_invent_scores_without_evidence():
    stats = report_stats([], ["What did you learn?"], 4900)
    assert stats["camera"]["score"] is None
    assert stats["speech"]["score"] is None
    assert stats["answered"] == 0 and stats["drills"] == []
