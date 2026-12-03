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

let quietUntil = 0;
/** Pause warnings briefly, for example while the browser's screen-share picker is open. */
export function suspendProctor(ms: number) { quietUntil = Date.now() + ms; }

export interface ProctorWarning { at: number; reason: string }

type Score = { categoryName: string; score: number };
const pick = (list: Score[], name: string) => list.find((item) => item.categoryName === name)?.score ?? 0;

/**
 * In-browser quiz proctoring: tab switches, leaving fullscreen, no face, more than one face, looking away,
 * and a mobile phone in view. Three warnings end the quiz. `strict` warns after about one second of looking away
 * (used in group quizzes). It is a deterrent, not tamper-proof security.
 */
export function useProctor(videoRef: React.RefObject<HTMLVideoElement>, active: boolean, onTerminate: () => void, strict = false) {
  const [warnings, setWarnings] = useState<ProctorWarning[]>([]);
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
  const awayLimit = strict ? 2 : 4; // consecutive checks: about 0.8 s strict, 2.8 s normal
  const goneLimit = strict ? 6 : 5;

  const warn = useCallback((reason: string) => {
    if (terminated.current || Date.now() < quietUntil) return;
    const now = Date.now();
    if (now - lastWarn.current < cooldown) return;
    lastWarn.current = now;
    count.current += 1;
    setWarnings((list) => list.concat({ at: now, reason }));
    setNotice(reason);
    if (count.current >= MAX_WARNINGS) {
      terminated.current = true;
      terminate.current();
    }
  }, [cooldown]);

  // Page-level rules: no switching tabs or windows, no leaving fullscreen.
  useEffect(() => {
    if (!active) return;
    let blurTimer = 0;
    const onHidden = () => { if (document.hidden) warn("You switched to another tab or window."); };
    const onBlur = () => { blurTimer = window.setTimeout(() => { if (!document.hidden && !document.hasFocus()) warn("You left the quiz window."); }, 900); };
    const onFocus = () => window.clearTimeout(blurTimer);
    const onFullscreen = () => { if (!document.fullscreenElement) warn("You exited full screen."); };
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
  }, [active, warn]);

  // Camera rules, checked on this device only. Nothing is uploaded or recorded by the checks.
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer = 0;
    let face: FaceLandmarker | undefined;
    let objects: ObjectDetector | undefined;
    let goneTicks = 0, awayTicks = 0, phoneHits = 0, crowdHits = 0, round = 0;

    async function load() {
      const vision = await import("@mediapipe/tasks-vision");
      let fileset;
      try { fileset = await vision.FilesetResolver.forVisionTasks(LOCAL_WASM); } catch { fileset = await vision.FilesetResolver.forVisionTasks(CDN_WASM); }
      face = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL, delegate: "CPU" }, runningMode: "VIDEO", numFaces: 2, outputFaceBlendshapes: true,
      });
      objects = await vision.ObjectDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: OBJECT_MODEL, delegate: "CPU" }, runningMode: "VIDEO", scoreThreshold: 0.35, maxResults: 6,
        categoryAllowlist: ["cell phone"],
      });
    }

    function tick() {
      const video = videoRef.current;
      if (stopped || !video || video.readyState < 2 || !face || !objects) return;
      round += 1;
      const ts = performance.now();
      try {
        const result = face.detectForVideo(video, ts);
        const faces = result.faceLandmarks;
        crowdHits = faces.length > 1 ? crowdHits + 1 : 0;
        if (crowdHits >= 2) { crowdHits = 0; warn("More than one person is visible."); }

        if (!faces.length) { goneTicks += 1; awayTicks = 0; }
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
          const away = yaw > YAW_LIMIT || side > GAZE_SIDE_LIMIT || up > GAZE_UP_LIMIT;
          awayTicks = away ? awayTicks + 1 : 0;
        }
        if (goneTicks >= goneLimit) { goneTicks = 0; warn("Your face is not visible to the camera."); }
        if (awayTicks >= awayLimit) { awayTicks = 0; warn("You looked away from the screen."); }

        if (!strict || round % 2 === 0) {
          phoneHits = objects.detectForVideo(video, ts + 1).detections.length ? phoneHits + 1 : 0;
          if (phoneHits >= 2) { phoneHits = 0; warn("A mobile phone was detected."); }
        }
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

  return { warn, warnings, notice, clearNotice: () => setNotice(""), visionReady, visionError, remaining: Math.max(0, MAX_WARNINGS - warnings.length) };
}
