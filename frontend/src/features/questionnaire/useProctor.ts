import { useCallback, useEffect, useRef, useState } from "react";
import type { FaceLandmarker, ObjectDetector } from "@mediapipe/tasks-vision";

const LOCAL_WASM = "/mediapipe/wasm";
const CDN_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm";
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const OBJECT_MODEL = "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

export const MAX_WARNINGS = 3;

// Looking away: head turned (nose far from the eye midpoint) or eyes pointing sideways/up (iris blendshapes).
const YAW_LIMIT = 0.3;
const GAZE_SIDE_LIMIT = 0.45;
const GAZE_UP_LIMIT = 0.55;
// Looking down (notes, a phone in the lap). Higher than up: reading the screen under the webcam already looks a bit down.
const GAZE_DOWN_LIMIT = 0.62;

let quietUntil = 0;
/** Pause warnings briefly, for example while the browser's screen-share picker is open. */
export function suspendProctor(ms: number) { quietUntil = Date.now() + ms; }

/** Machine-readable rule that was broken (saved with interview reports for audit). */
export type ProctorCode =
  | "tab_switch" | "window_blur" | "fullscreen_exit" | "no_face" | "multiple_faces" | "looking_away" | "phone"
  | "talking" | "other_voice" | "camera_off" | "second_screen" | "devtools" | "screenshot"
  | "book" | "second_device" | "typing" | "copy_paste" | "face_far" | "other";

export interface ProctorWarning { at: number; reason: string; code: ProctorCode; snapshot?: string | null }

export interface ProctorOptions {
  /** Faster checks and about one second of looking away (group quizzes). */
  strict?: boolean;
  /** Warnings before termination (default 3). */
  maxWarnings?: number;
  /** How long the candidate may look away before a warning, in ms. */
  awayMs?: number;
  /** Word used in messages, e.g. "quiz" or "interview". */
  label?: string;
  /** Rules that count as this many warnings at once (strict exams: a phone counts double). */
  weights?: Partial<Record<ProctorCode, number>>;
  /** Also watch for books / notes and a second laptop, and for the face being too far from the camera. */
  extraObjects?: boolean;
  /** Takes a small camera picture as evidence when a warning is given. */
  snapshot?: () => string | null;
}

type Score = { categoryName: string; score: number };
const pick = (list: Score[], name: string) => list.find((item) => item.categoryName === name)?.score ?? 0;

/**
 * In-browser quiz proctoring: tab switches, leaving fullscreen, no face, more than one face, looking away,
 * and a mobile phone in view. Three warnings end the quiz. `strict` warns after about one second of looking away
 * (used in group quizzes). It is a deterrent, not tamper-proof security.
 */
export function useProctor(videoRef: React.RefObject<HTMLVideoElement>, active: boolean, onTerminate: () => void,
  strictOrOptions: boolean | ProctorOptions = false) {
  const options = typeof strictOrOptions === "boolean" ? { strict: strictOrOptions } : strictOrOptions;
  const strict = options.strict ?? false;
  const maxWarnings = options.maxWarnings ?? MAX_WARNINGS;
  const label = options.label ?? "quiz";
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [warnings, setWarnings] = useState<ProctorWarning[]>([]);
  const [strikes, setStrikes] = useState(0);
  const [notice, setNotice] = useState("");
  const [visionReady, setVisionReady] = useState(false);
  const [visionError, setVisionError] = useState("");
  const lastWarn = useRef(0);
  const count = useRef(0);
  const terminated = useRef(false);
  const terminate = useRef(onTerminate);
  terminate.current = onTerminate;

  const cooldown = strict ? 3000 : 5000;
  const tickMs = strict ? 400 : 700;
  // consecutive checks: about 0.8 s strict, 2.8 s normal, or the caller's own limit
  const awayLimit = options.awayMs ? Math.max(1, Math.round(options.awayMs / tickMs)) : strict ? 2 : 4;
  const goneLimit = strict ? 6 : 5;

  /** Returns true when the warning was given (false while in the cooldown after another warning). */
  const warn = useCallback((reason: string, code: ProctorCode = "other"): boolean => {
    if (terminated.current || Date.now() < quietUntil) return false;
    const now = Date.now();
    if (now - lastWarn.current < cooldown) return false;
    lastWarn.current = now;
    count.current += optionsRef.current.weights?.[code] ?? 1;
    setStrikes(count.current);
    let snapshot: string | null = null;
    try { snapshot = optionsRef.current.snapshot?.() ?? null; } catch { snapshot = null; }
    setWarnings((list) => list.concat({ at: now, reason, code, snapshot }));
    setNotice(reason);
    if (count.current >= maxWarnings) {
      terminated.current = true;
      terminate.current();
    }
    return true;
  }, [cooldown, maxWarnings]);

  // Page-level rules: no switching tabs or windows, no leaving fullscreen.
  useEffect(() => {
    if (!active) return;
    let blurTimer = 0;
    const onHidden = () => { if (document.hidden) warn("You switched to another tab or window.", "tab_switch"); };
    const onBlur = () => { blurTimer = window.setTimeout(() => { if (!document.hidden && !document.hasFocus()) warn(`You left the ${label} window.`, "window_blur"); }, 900); };
    const onFocus = () => window.clearTimeout(blurTimer);
    const onFullscreen = () => { if (!document.fullscreenElement) warn("You exited full screen.", "fullscreen_exit"); };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      window.clearTimeout(blurTimer);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [active, warn, label]);

  // Camera rules, checked on this device only. Nothing is uploaded or recorded by the checks.
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer = 0;
    let face: FaceLandmarker | undefined;
    let objects: ObjectDetector | undefined;
    let goneTicks = 0, awayTicks = 0, crowdHits = 0, bookHits = 0, laptopHits = 0, farTicks = 0;
    // Phone evidence that builds up over checks (decays by half each check), so one clear frame or a few weak ones are enough.
    let phoneEvidence = 0;
    let awaySince = 0;
    const extra = optionsRef.current.extraObjects ?? false;

    async function load() {
      const vision = await import("@mediapipe/tasks-vision");
      let fileset;
      try { fileset = await vision.FilesetResolver.forVisionTasks(LOCAL_WASM); } catch { fileset = await vision.FilesetResolver.forVisionTasks(CDN_WASM); }
      face = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL, delegate: "CPU" }, runningMode: "VIDEO", numFaces: 2, outputFaceBlendshapes: true,
      });
      objects = await vision.ObjectDetector.createFromOptions(fileset, {
        // Low threshold + evidence over time: a phone held in a hand is often scored only 0.25-0.4 per frame.
        // "remote" is included because the COCO model often labels a phone held up to the camera as a remote.
        baseOptions: { modelAssetPath: OBJECT_MODEL, delegate: "CPU" }, runningMode: "VIDEO", scoreThreshold: 0.22, maxResults: 8,
        categoryAllowlist: extra ? ["cell phone", "remote", "book", "laptop"] : ["cell phone", "remote"],
      });
    }

    function tick() {
      const video = videoRef.current;
      if (stopped || !video || video.readyState < 2 || !face || !objects) return;
      const ts = performance.now();
      try {
        // Objects first, so a phone is reported even when holding it up also hides the face or turns the head.
        const best: Record<string, number> = {};
        for (const d of objects.detectForVideo(video, ts).detections) {
          const top = d.categories?.[0];
          if (top?.categoryName) best[top.categoryName] = Math.max(best[top.categoryName] ?? 0, top.score);
        }
        const phoneNow = Math.max(best["cell phone"] ?? 0, (best.remote ?? 0) * 0.8);
        phoneEvidence = Math.min(1.5, phoneEvidence * 0.5 + phoneNow);
        bookHits = (best.book ?? 0) >= 0.35 ? bookHits + 1 : 0;
        laptopHits = (best.laptop ?? 0) >= 0.35 ? laptopHits + 1 : 0;
        // Evidence is kept if the warning is blocked by the cooldown, so it fires as soon as the cooldown ends.
        if (phoneEvidence >= 0.55 && warn("A mobile phone was detected.", "phone")) phoneEvidence = 0;
        if (bookHits >= 2 && warn("A book or notes were detected.", "book")) bookHits = 0;
        if (laptopHits >= 2 && warn("Another laptop or screen was detected.", "second_device")) laptopHits = 0;

        const result = face.detectForVideo(video, ts + 1);
        const faces = result.faceLandmarks;
        crowdHits = faces.length > 1 ? crowdHits + 1 : 0;
        if (crowdHits >= 2) { crowdHits = 0; warn("More than one person is visible.", "multiple_faces"); }

        if (!faces.length) { goneTicks += 1; awayTicks = 0; awaySince = 0; farTicks = 0; }
        else {
          goneTicks = 0;
          const lm = faces[0];
          const eyeSpan = Math.abs(lm[263].x - lm[33].x);
          const yaw = eyeSpan > 0.01 ? Math.abs(lm[1].x - (lm[33].x + lm[263].x) / 2) / eyeSpan : 0;
          const shapes = (result.faceBlendshapes?.[0]?.categories ?? []) as Score[];
          const toLeft = pick(shapes, "eyeLookOutLeft") + pick(shapes, "eyeLookInRight");
          const toRight = pick(shapes, "eyeLookInLeft") + pick(shapes, "eyeLookOutRight");
          const side = Math.max(toLeft, toRight) / 2;
          const up = (pick(shapes, "eyeLookUpLeft") + pick(shapes, "eyeLookUpRight")) / 2;
          const down = (pick(shapes, "eyeLookDownLeft") + pick(shapes, "eyeLookDownRight")) / 2;
          // Strict mode (interviews) also counts looking down, e.g. reading notes or a phone below the camera.
          const away = yaw > YAW_LIMIT || side > GAZE_SIDE_LIMIT || up > GAZE_UP_LIMIT || (extra && down > GAZE_DOWN_LIMIT);
          awayTicks = away ? awayTicks + 1 : 0;
          awaySince = away ? awaySince || Date.now() : 0;
          // Face width under 12% of the frame for about 5 s: sitting too far away to be checked properly.
          const faceWidth = Math.abs(lm[454].x - lm[234].x);
          farTicks = extra && faceWidth < 0.12 ? farTicks + 1 : 0;
        }
        if (goneTicks >= goneLimit) { goneTicks = 0; warn("Your face is not visible to the camera.", "no_face"); }
        // Looking away is timed in real seconds (e.g. 5 s continuously in interviews), not in checks.
        const awayMs = optionsRef.current.awayMs;
        if (awayMs ? awaySince && Date.now() - awaySince >= awayMs : awayTicks >= awayLimit) {
          awayTicks = 0; awaySince = 0;
          warn(awayMs ? `You looked away from the screen for ${Math.round(awayMs / 1000)} seconds.` : "You looked away from the screen.", "looking_away");
        }
        if (farTicks * tickMs >= 5000) { farTicks = 0; warn("Sit closer: your face is too far from the camera.", "face_far"); }

      } catch {
        /* a skipped frame is fine */
      }
    }

    load()
      .then(() => { if (!stopped) { setVisionReady(true); timer = window.setInterval(tick, tickMs); } })
      .catch(() => setVisionError("Camera checks could not load (check your internet). Tab and full-screen rules still apply."));

    return () => {
      stopped = true;
      window.clearInterval(timer);
      face?.close();
      objects?.close();
    };
  }, [active, videoRef, warn, tickMs, awayLimit, goneLimit, strict]);

  /** Clears warnings for a new attempt (the interview room can be reused). */
  const reset = useCallback(() => {
    count.current = 0; lastWarn.current = 0; terminated.current = false;
    setWarnings([]); setStrikes(0); setNotice("");
  }, []);

  return { warn, reset, warnings, notice, clearNotice: () => setNotice(""), visionReady, visionError, remaining: Math.max(0, maxWarnings - strikes), maxWarnings, strikes };
}
