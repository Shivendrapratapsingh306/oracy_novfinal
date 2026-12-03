import { useCallback, useEffect, useRef, useState } from "react";
import type { FaceDetector, ObjectDetector } from "@mediapipe/tasks-vision";

const LOCAL_WASM = "/mediapipe/wasm";
const CDN_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm";
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
const OBJECT_MODEL = "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

export const MAX_WARNINGS = 3;
const TICK_MS = 700;
const COOLDOWN_MS = 5000;
const FACE_GONE_MS = 3500;
const AWAY_MS = 3000;
const YAW_LIMIT = 0.5; // nose offset from the eye midpoint, as a share of the eye distance

export interface ProctorWarning { at: number; reason: string }

/**
 * In-browser quiz proctoring: tab switches, leaving fullscreen, no face, more than one face, looking away,
 * and a mobile phone in view. Three warnings end the quiz. It is a deterrent, not tamper-proof security.
 */
export function useProctor(videoRef: React.RefObject<HTMLVideoElement>, active: boolean, onTerminate: () => void) {
  const [warnings, setWarnings] = useState<ProctorWarning[]>([]);
  const [notice, setNotice] = useState("");
  const [visionReady, setVisionReady] = useState(false);
  const [visionError, setVisionError] = useState("");
  const lastWarn = useRef(0);
  const count = useRef(0);
  const terminated = useRef(false);
  const terminate = useRef(onTerminate);
  terminate.current = onTerminate;

  const warn = useCallback((reason: string) => {
    if (terminated.current) return;
    const now = Date.now();
    if (now - lastWarn.current < COOLDOWN_MS) return;
    lastWarn.current = now;
    count.current += 1;
    setWarnings((list) => list.concat({ at: now, reason }));
    setNotice(reason);
    if (count.current >= MAX_WARNINGS) {
      terminated.current = true;
      terminate.current();
    }
  }, []);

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

  // Camera rules, checked about every 0.7 s on the device. Nothing is uploaded or recorded.
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer = 0;
    let face: FaceDetector | undefined;
    let objects: ObjectDetector | undefined;
    let goneMs = 0, awayMs = 0, phoneHits = 0, crowdHits = 0;

    async function load() {
      const vision = await import("@mediapipe/tasks-vision");
      let fileset;
      try { fileset = await vision.FilesetResolver.forVisionTasks(LOCAL_WASM); } catch { fileset = await vision.FilesetResolver.forVisionTasks(CDN_WASM); }
      face = await vision.FaceDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL, delegate: "CPU" }, runningMode: "VIDEO", minDetectionConfidence: 0.5,
      });
      objects = await vision.ObjectDetector.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: OBJECT_MODEL, delegate: "CPU" }, runningMode: "VIDEO", scoreThreshold: 0.35, maxResults: 6,
        categoryAllowlist: ["cell phone"],
      });
    }

    function tick() {
      const video = videoRef.current;
      if (stopped || !video || video.readyState < 2 || !face || !objects) return;
      const ts = performance.now();
      try {
        const faces = face.detectForVideo(video, ts).detections;
        crowdHits = faces.length > 1 ? crowdHits + 1 : 0;
        if (crowdHits >= 2) { crowdHits = 0; warn("More than one person is visible."); }

        if (!faces.length) { goneMs += TICK_MS; awayMs = 0; }
        else {
          goneMs = 0;
          const marks = faces[0].keypoints;
          if (marks.length >= 3) {
            const eyes = Math.abs(marks[0].x - marks[1].x);
            const yaw = eyes > 0.01 ? Math.abs(marks[2].x - (marks[0].x + marks[1].x) / 2) / eyes : 0;
            awayMs = yaw > YAW_LIMIT ? awayMs + TICK_MS : 0;
          }
        }
        if (goneMs >= FACE_GONE_MS) { goneMs = 0; warn("Your face is not visible to the camera."); }
        if (awayMs >= AWAY_MS) { awayMs = 0; warn("You are looking away from the screen."); }

        phoneHits = objects.detectForVideo(video, ts + 1).detections.length ? phoneHits + 1 : 0;
        if (phoneHits >= 2) { phoneHits = 0; warn("A mobile phone was detected."); }
      } catch {
        /* a skipped frame is fine */
      }
    }

    load()
      .then(() => { if (!stopped) { setVisionReady(true); timer = window.setInterval(tick, TICK_MS); } })
      .catch(() => setVisionError("Camera checks could not load (check your internet). Tab and full-screen rules still apply."));

    return () => {
      stopped = true;
      window.clearInterval(timer);
      face?.close();
      objects?.close();
    };
  }, [active, videoRef, warn]);

  return { warnings, notice, clearNotice: () => setNotice(""), visionReady, visionError, remaining: Math.max(0, MAX_WARNINGS - warnings.length) };
}
