"""Integrity score for a proctored interview, worked out on the server from the saved warnings.

Same penalty table as frontend/src/features/interview/proctoring/integrity.ts.
"""

PENALTY = {
    "phone": 30, "multiple_faces": 30, "other_voice": 20, "tab_switch": 20, "camera_off": 20, "second_screen": 20,
    "devtools": 20, "screenshot": 20, "window_blur": 15, "fullscreen_exit": 15, "no_face": 15, "looking_away": 10,
    "talking": 10, "other": 10, "book": 25, "second_device": 25, "typing": 15, "copy_paste": 15, "face_far": 10,
}


def integrity_score(codes: list[str], terminated: bool) -> dict:
    score = 100
    counts: dict[str, int] = {}
    for code in codes:
        code = code if code in PENALTY else "other"
        counts[code] = counts.get(code, 0) + 1
        score -= PENALTY[code]
    if terminated:
        score = min(score, 40)
    score = max(0, score)
    band = "High" if score >= 80 else "Medium" if score >= 50 else "Low"
    return {"score": score, "band": band, "by_rule": counts}
