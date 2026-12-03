from collections import Counter

from app.services.interview_audio import pace_band as pace_band_for

PRESENCE_WEIGHTS = {"framing": 30, "gaze": 30, "shoulders": 20, "head": 20}


def camera_stats(windows):
    samples = [window["vision"] for window in windows if window.get("vision")]
    frames = sum(sample.get("frames", 0) for sample in samples)
    face_frames = sum(sample.get("face_frames", 0) for sample in samples)
    visibility = face_frames / frames if frames else None
    signals = {}
    for name in PRESENCE_WEIGHTS:
        counts = [sample.get("presence", {}).get(name, {}) for sample in samples]
        observed = sum(count.get("observed", 0) for count in counts)
        aligned = sum(count.get("aligned", 0) for count in counts)
        signals[name] = {"percent": round(100 * aligned / observed) if observed >= 15 else None,
                         "observed_frames": observed}

    weighted = [(signals[name]["percent"], weight) for name, weight in PRESENCE_WEIGHTS.items()
                if signals[name]["percent"] is not None]
    score = None
    if frames >= 30 and visibility is not None and weighted:
        average = sum(value * weight for value, weight in weighted) / sum(weight for _, weight in weighted)
        score = round(average * visibility)

    return {"score": score, "frames": frames, "face_visible_percent": round(100 * visibility) if visibility is not None else None,
            "signals": signals}


def speech_stats(windows):
    fillers = [word for window in windows for word in window.get("fillers", [])]
    count = sum(window.get("word_count", max(0, len(window.get("text", "").split()) - len(window.get("fillers", []))))
                for window in windows)
    answer_ms = sum(window["end_ms"] - window["start_ms"] for window in windows)
    pace = round(count * 60_000 / answer_ms) if count and answer_ms > 0 else None
    filler_rate = round(100 * len(fillers) / (count + len(fillers)), 1) if count else None
    pauses = sum(window.get("pause_count", 0) for window in windows)
    grammar = [item for window in windows for item in window.get("grammar", [])]
    tones = Counter(window["tone"]["label"] for window in windows if window.get("tone"))
    tone_windows = tones.total()
    score = None
    if count >= 12 and answer_ms >= 5000 and pace is not None and filler_rate is not None:
        pace_score = max(0, 100 - 1.25 * max(0, 105 - pace, pace - 175))
        filler_score = max(0, 100 - 5 * filler_rate)
        pause_rate = pauses * 60_000 / answer_ms
        fluency_score = max(0, 100 - 4 * max(0, pause_rate - 6))
        score = round(0.50 * pace_score + 0.35 * filler_score + 0.15 * fluency_score)

    return {
        "score": score, "words": count, "answer_ms": answer_ms, "wpm": pace, "fillers": len(fillers),
        "fillers_per_100_words": filler_rate, "pauses": pauses, "grammar_count": len(grammar),
        "grammar_examples": sorted(grammar, key=lambda item: item["start_ms"])[:4],
        "top_fillers": [{"word": word, "count": amount} for word, amount in Counter(
            item["text"].lower().strip(".,!?;:") for item in fillers).most_common(4)],
        "tone_windows": tone_windows,
        "tones": [{"label": label, "percent": round(100 * amount / tone_windows)} for label, amount in tones.most_common()],
    }


def _pct(part, whole, minimum=15):
    return round(100 * part / whole) if whole >= minimum else None


def body_stats(windows):
    """Eye contact, posture, movement, expressions and lighting summed over all answer windows."""
    samples = [window["vision"] for window in windows if window.get("vision")]
    total = lambda part, field: sum((sample.get(part) or {}).get(field) or 0 for sample in samples)
    eye_observed = total("eye_contact", "observed")
    posture_observed = total("posture", "observed")
    expression_observed = total("expression", "observed")
    tilts = [sample["posture"]["shoulder_tilt_deg"] for sample in samples
             if sample.get("posture") and sample["posture"].get("shoulder_tilt_deg") is not None]
    energies = [sample["motion"]["energy"] for sample in samples
                if sample.get("motion") and sample["motion"].get("energy") is not None]
    lit = [sample["lighting"] for sample in samples if sample.get("lighting")]
    seconds = sum(window["end_ms"] - window["start_ms"] for window in windows if window.get("vision")) / 1000
    eye = {"percent": _pct(total("eye_contact", "on_camera"), eye_observed), "away_events": total("eye_contact", "away_events"),
           "observed_frames": eye_observed}
    posture = {
        "upright_percent": _pct(total("posture", "upright"), posture_observed),
        "slouch_percent": _pct(total("posture", "slouched"), posture_observed),
        "lean_in_percent": _pct(total("posture", "lean_in"), posture_observed),
        "lean_back_percent": _pct(total("posture", "lean_back"), posture_observed),
        "shoulder_tilt_deg": round(sum(tilts) / len(tilts), 1) if tilts else None,
    }
    motion = {
        # Frames are sampled at up to ~8 pose readings a second, so fidget frames / 8 approximates seconds.
        "fidget_seconds": round(total("motion", "fidget_frames") / 8),
        "hand_to_face": total("motion", "hand_to_face_frames"),
        "nods": total("motion", "nods"), "shakes": total("motion", "shakes"),
        "energy": round(sum(energies) / len(energies), 2) if energies else None,
    }
    expression = {
        "smile_percent": _pct(total("expression", "smile"), expression_observed),
        "neutral_percent": _pct(total("expression", "neutral"), expression_observed),
        "brow_tension_percent": _pct(total("expression", "brow_tension"), expression_observed),
        "lip_press_percent": _pct(total("expression", "lip_press"), expression_observed),
        "blinks_per_minute": round(total("expression", "blinks") * 60 / seconds) if expression_observed >= 15 and seconds >= 10 else None,
    }
    lit_seconds = sum(item.get("seconds", 0) for item in lit)
    lighting = {
        "face_luma": round(sum(item["face_luma"] for item in lit) / len(lit), 2) if lit else None,
        "backlit_percent": round(100 * sum(item.get("backlit_seconds", 0) for item in lit) / lit_seconds) if lit_seconds else None,
    }
    parts = [(eye["percent"], 0.45), (posture["upright_percent"], 0.35)]
    if motion["energy"] is not None:
        calm = max(0, 100 - 100 * motion["fidget_seconds"] / max(1, seconds))
        parts.append((calm, 0.20))
    usable = [(value, weight) for value, weight in parts if value is not None]
    score = round(sum(value * weight for value, weight in usable) / sum(weight for _, weight in usable)) if usable else None
    return {"score": score, "eye_contact": eye, "posture": posture, "motion": motion, "expression": expression,
            "lighting": lighting}


def voice_stats(windows):
    pitched = [window["pitch"] for window in windows if (window.get("pitch") or {}).get("median_hz")]
    volumes = [window["volume_dbfs"] for window in windows if window.get("volume_dbfs") is not None]
    crutches = [word for window in windows for word in window.get("crutches") or []]
    bands = Counter(window.get("pace_band") for window in windows if window.get("pace_band"))
    medians = sorted(item["median_hz"] for item in pitched)
    ranges = [item["range_st"] for item in pitched if item.get("range_st") is not None]
    return {
        "pitch_median_hz": medians[len(medians) // 2] if medians else None,
        "pitch_range_st": round(sum(ranges) / len(ranges), 1) if ranges else None,
        "monotone_answers": 0,
        "volume_dbfs": round(sorted(volumes)[len(volumes) // 2], 1) if volumes else None,
        "quiet_percent": round(100 * sum(v < -35 for v in volumes) / len(volumes)) if volumes else None,
        "pace_bands": {band: bands.get(band, 0) for band in ("too-slow", "good", "too-fast")},
        "crutches": len(crutches),
        "top_crutches": [{"word": word, "count": amount} for word, amount in Counter(
            item["text"].lower().strip(".,!?;:") for item in crutches).most_common(4)],
        "repetitions": sum(window.get("repetitions") or 0 for window in windows),
    }


def practice_drills(camera, speech, body=None, voice=None):
    drills = []
    pace = speech["wpm"]
    if speech["fillers"]:
        word = speech["top_fillers"][0]["word"]
        drills.append(f"Repeat one answer and replace “{word}” with a brief silent pause.")
    elif pace is not None and speech["score"] is not None and not 105 <= pace <= 175:
        drills.append("Give a 45-second answer with one short pause between the situation, your action, and the result.")
    if speech["grammar_examples"]:
        example = speech["grammar_examples"][0]
        drills.append(f"Say “{example['suggestion']}” in a complete sentence, then repeat the answer in your own words.")
    camera_drills = {
        "framing": "Set the camera at eye level and check that your face stays centered during a full answer.",
        "gaze": "Place a small cue by the webcam. Look toward it while delivering your opening and closing sentences.",
        "shoulders": "Keep both shoulders in frame and use the preview to bring them level before answering.",
        "head": "Check your head alignment in the preview, then repeat one answer at a comfortable pace.",
    }
    observed = [(item["percent"], name) for name, item in camera["signals"].items() if item["percent"] is not None]
    if observed and min(observed)[0] < 75:
        drills.append(camera_drills[min(observed)[1]])
    if body and body["eye_contact"]["percent"] is not None and body["eye_contact"]["percent"] < 60:
        drills.append("Put a small sticker next to your webcam and finish each key sentence looking at it.")
    elif body and body["posture"]["slouch_percent"] is not None and body["posture"]["slouch_percent"] > 30:
        drills.append("Sit back in your chair with both feet on the floor and raise the screen to eye level before you answer.")
    if voice and voice["monotone_answers"]:
        drills.append("Read one answer aloud and lift your voice on the result or number you are proud of.")
    elif voice and voice["crutches"] >= 3 and voice["top_crutches"]:
        drills.append(f"Record a 30-second answer without saying “{voice['top_crutches'][0]['word']}”; pause instead.")
    if not drills and speech["words"]:
        drills.append("Repeat one answer and add a measurable result that shows what your action changed.")
    return drills[:4]


def report_stats(evidence, questions, duration_ms):
    camera = camera_stats(evidence)
    speech = speech_stats(evidence)
    body = body_stats(evidence)
    voice = voice_stats(evidence)
    answers = []
    for index, question in enumerate(questions):
        windows = [window for window in evidence if window.get("question_index") == index or
                   (window.get("question_index") is None and question in window.get("questions", [])[:1])]
        stats = speech_stats(windows)
        answer_voice = voice_stats(windows)
        answer_body = body_stats(windows)
        monotone = answer_voice["pitch_range_st"] is not None and answer_voice["pitch_range_st"] < 2.5 and stats["words"] >= 15
        voice["monotone_answers"] += int(monotone)
        answers.append({"question": question, "words": stats["words"], "answer_ms": stats["answer_ms"],
                        "wpm": stats["wpm"], "fillers": stats["fillers"], "grammar_count": stats["grammar_count"],
                        "tone": stats["tones"][0]["label"] if stats["tones"] else None,
                        "pace_band": pace_band_for(stats["wpm"]) if stats["words"] >= 12 else None,
                        "pitch_range_st": answer_voice["pitch_range_st"], "monotone": monotone,
                        "crutches": answer_voice["crutches"],
                        "eye_contact_percent": answer_body["eye_contact"]["percent"]})
    return {
        "camera": camera, "speech": speech, "body": body, "voice": voice, "answers": answers,
        "drills": practice_drills(camera, speech, body, voice),
        "overall": overall_score(camera, speech, body),
        "duration_ms": duration_ms if duration_ms is not None else max((item["end_ms"] for item in evidence), default=0),
        "answered": sum(answer["words"] > 0 for answer in answers),
    }


def overall_score(camera, speech, body):
    """Practice heuristic combining delivery (speech) and presence (camera + body). Not a hiring prediction."""
    parts = [(speech["score"], 0.5), (body["score"] if body["score"] is not None else camera["score"], 0.5)]
    usable = [(value, weight) for value, weight in parts if value is not None]
    return round(sum(value * weight for value, weight in usable) / sum(weight for _, weight in usable)) if usable else None
