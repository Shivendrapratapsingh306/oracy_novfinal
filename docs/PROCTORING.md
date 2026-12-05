# Proctoring (quiz and video interview)

The video interview uses the same proctoring as the proctored quiz, plus a lockdown of the page and an integrity score
that is saved with the report.

## Before the interview (system check)

1. Camera on and face found (existing camera check and optional eye-contact calibration).
2. **Voice check:** 2 s of silence (room noise level), then the candidate reads a sentence (their own pitch).
3. **One screen:** a second monitor blocks the start (`window.screen.isExtended`, Chromium).
4. **Consent:** the candidate agrees to the rules. Start stays disabled until all of this is done.
5. Start opens **full screen**.

## During the interview

| Rule | How it is detected | Code |
|---|---|---|
| Tab or app switch | `visibilitychange` (page hidden) | `tab_switch` |
| Clicking outside the window | window `blur` for over 0.9 s while the page is still visible | `window_blur` |
| Leaving full screen | `fullscreenchange`; a cover blocks the page until full screen returns | `fullscreen_exit` |
| No face | MediaPipe FaceLandmarker finds no face for about 3.5 s | `no_face` |
| Another person | FaceLandmarker finds 2 faces twice in a row | `multiple_faces` |
| Looking away | head yaw from landmarks (nose vs eye midpoint) or eye-gaze blendshapes (sideways, up, and down in interviews), for 5 s in a row, timed in real seconds | `looking_away` |
| Book or notes | Object detector class "book", twice in a row | `book` |
| Another laptop / screen | Object detector class "laptop", twice in a row | `second_device` |
| Face too far | face narrower than 12% of the frame for about 5 s | `face_far` |
| Typing | 8 key presses within 10 s (nothing needs typing in the interview) | `typing` |
| Copy / cut / paste | clipboard events (blocked and warned) | `copy_paste` |
| Mobile phone | MediaPipe ObjectDetector, **EfficientDet-Lite2** (448 px) on the GPU (Lite0 on CPU as fallback), COCO "cell phone" + "remote" × 0.8, threshold 0.15. Each tick checks the whole frame **and one zoomed crop** (left / right / centre in turn) so a hand-held phone looks bigger. Evidence `e = 0.65·e + score`, warning at e ≥ 0.45; kept through the cooldown of another warning. Add `?debug=proctor` to the page URL to see the live phone score | `phone` |
| Another voice | microphone pitch (autocorrelation) more than 40% away from the voice-check pitch, twice in a row; paused while Maya speaks | `other_voice` |
| Camera off | camera track stops | `camera_off` |
| Second screen plugged in | `screen` change event | `second_screen` |
| Developer tools | F12, Ctrl/Cmd+Shift+I/J/C | `devtools` |
| Screenshot | Print Screen key | `screenshot` |

Blocked without a warning: links, the back button, refresh, closing the tab (browser confirm), copy, cut, paste,
right-click, text selection, drag, Ctrl/Cmd + C V X A P S U F R. The Hint and Show answer buttons and the
camera/mic toggles are hidden.

A warning is shown at the top of the page. A 5 s cool-down stops one event from counting many times.
**3 warnings end the interview automatically.** Serious rules (phone, another person, another laptop or screen,
developer tools) count as **two** warnings. Each warning saves a 160x120 JPEG from the camera (first 10 only, about
5 KB each) as evidence; the candidate agrees to this before starting, and admins see the pictures with the warning.
The only way out is End interview.

## Integrity score

`100 − penalties`, at least 0; a terminated interview is capped at 40. High ≥ 80, Medium ≥ 50, Low below.
Penalties: phone 30, another person 30, another voice 20, tab switch 20, camera off 20, second screen 20,
developer tools 20, screenshot 20, book or notes 25, another laptop 25, left window 15, left full screen 15,
no face 15, typing 15, copy/paste 15, looking away 10, face too far 10.

The browser sends only the list of warnings (`POST /interviews/{id}/proctoring`); the server checks the codes and
works out the score itself (`backend/app/services/proctoring.py`), so it cannot be edited in the browser. The saved
report shows the score and every warning with its time.

## Privacy

All camera and microphone checks run in the browser. No video or audio is uploaded; only the warning list and one small
picture per warning (with consent).

## Limits

Browsers do not let a web page block Alt+Tab, the Windows key, other devices or a second person off camera; these
rules detect and warn, they are a deterrent and not tamper-proof. For high-stakes use, a locked-down browser such as
Safe Exam Browser is the next step.
