import { FaceLandmarker, FilesetResolver, ImageSegmenter, PoseLandmarker } from "@mediapipe/tasks-vision";
import { evaluateAttire, type Rgb } from "./attireColors";
import {
  DEFAULT_BASELINE, expressionReading, eyeContact, headPoseFromMatrix, motionReading, postureReading, upperBody,
  type Baseline, type UpperBody,
} from "./interviewBody";
import { classifyFaceCues, smoothCue } from "./interviewFaceCues";
import { classifyPosture } from "./interviewPosture";
import type { FaceCues, HeadAlignment, MotionReading, PostureReading, ShoulderAlignment, VisionWorkerMessage } from "./interviewProtocol";

const LOCAL_WASM = "/mediapipe/wasm";
const CDN_WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const POSE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const SEGMENTER_URL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite";

type Fileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
type Frame = VideoFrame | ImageBitmap;

let fileset: Fileset | undefined;
let detector: FaceLandmarker | undefined;
let poseDetector: PoseLandmarker | undefined;
let segmenter: ImageSegmenter | undefined;
let useGpu = false;
let shoulders: ShoulderAlignment | "loading" | "unavailable" = "loading";
let headAlignment: HeadAlignment = "out-of-frame";
let nextPoseAt = 0;
let lastBody: { body: UpperBody; ts: number } | null = null;
let nextLightAt = 0;
let baseline: Baseline = DEFAULT_BASELINE;
let calibrated = false;
let calibration: { until: number; durationMs: number; yaw: number[]; pitch: number[]; gx: number[]; gy: number[]; neck: number[]; width: number[]; tilt: number[] } | null = null;
let attire: { frames: number; skin: Rgb[]; clothes: Rgb[] } | null = null;

const smoothEyeContact = smoothCue<FaceCues["eyeContact"]>("no-face", 240);
const smoothHeadTilt = smoothCue<FaceCues["headTilt"]>("no-face", 200);
const smoothFaceDirection = smoothCue<FaceCues["faceDirection"]>("no-face", 240);
const smoothFacePosition = smoothCue<FaceCues["facePosition"]>("no-face", 200);
const smoothShoulders = smoothCue<ShoulderAlignment | "loading">("loading", 350);
const smoothHeadAlignment = smoothCue<HeadAlignment>("out-of-frame", 350);

function hasHardwareGraphics() {
  try {
    const gl = new OffscreenCanvas(1, 1).getContext("webgl2");
    const details = gl?.getExtension("WEBGL_debug_renderer_info");
    const renderer = details ? gl?.getParameter(details.UNMASKED_RENDERER_WEBGL) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return typeof renderer === "string" && renderer.length > 0 && !/swiftshader|llvmpipe|software/i.test(renderer);
  } catch {
    return false;
  }
}

function send(message: VisionWorkerMessage) {
  self.postMessage(message);
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

async function loadFileset() {
  try {
    return await FilesetResolver.forVisionTasks(`${self.location.origin}${LOCAL_WASM}`);
  } catch {
    return FilesetResolver.forVisionTasks(CDN_WASM);
  }
}

async function loadPose(files: Fileset) {
  try {
    poseDetector = await PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: useGpu ? "GPU" : "CPU" },
      runningMode: "VIDEO", numPoses: 1,
    });
  } catch {
    shoulders = "unavailable";
  }
}

function updatePose(image: Frame, ts: number, aspectRatio: number): { posture?: PostureReading; motion?: MotionReading } {
  if (!poseDetector || ts < nextPoseAt) return {};
  try {
    const started = performance.now();
    const result = poseDetector.detectForVideo(image, ts);
    // Pose runs up to ~8 times a second and slows down on busy devices so face tracking stays smooth.
    nextPoseAt = ts + Math.max(125, Math.min(400, (performance.now() - started) * 8));
    const landmarks = result.landmarks[0];
    const reading = classifyPosture(landmarks, aspectRatio);
    shoulders = smoothShoulders(reading.shoulders, ts);
    headAlignment = smoothHeadAlignment(reading.headAlignment, ts);
    const body = upperBody(landmarks, aspectRatio);
    if (!body) {
      lastBody = null;
      return {};
    }
    if (calibration) {
      if (body.neck != null) calibration.neck.push(body.neck);
      calibration.width.push(body.shoulderWidth);
      calibration.tilt.push(body.tiltDeg);
    }
    const motion = motionReading(lastBody && ts - lastBody.ts < 1000 ? lastBody.body : null, body, lastBody ? ts - lastBody.ts : 0, aspectRatio);
    lastBody = { body, ts };
    return { posture: postureReading(body, baseline), motion };
  } catch {
    poseDetector.close();
    poseDetector = undefined;
    shoulders = "unavailable";
    headAlignment = "out-of-frame";
    return {};
  }
}

/** Mean brightness of the face box versus the whole picture, from a tiny copy of the frame. */
function measureLighting(image: Frame, box: { x0: number; y0: number; x1: number; y1: number } | null) {
  const w = 64;
  const h = 36;
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return undefined;
  ctx.drawImage(image, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let face = 0, faceCount = 0, all = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = (y * w + x) * 4;
      const luma = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
      all += luma;
      if (box && x / w >= box.x0 && x / w <= box.x1 && y / h >= box.y0 && y / h <= box.y1) {
        face += luma;
        faceCount += 1;
      }
    }
  }
  if (!faceCount) return undefined;
  const faceLuma = face / faceCount;
  const rest = (all - face) / Math.max(1, w * h - faceCount);
  return { faceLuma: Math.round(faceLuma * 100) / 100, backlit: rest - faceLuma > 0.22 };
}

async function sampleAttire(image: Frame) {
  if (!attire) return;
  try {
    if (!segmenter) {
      segmenter = await ImageSegmenter.createFromOptions(fileset!, {
        baseOptions: { modelAssetPath: SEGMENTER_URL, delegate: useGpu ? "GPU" : "CPU" },
        runningMode: "IMAGE", outputCategoryMask: true, outputConfidenceMasks: false,
      });
    }
    const size = 256;
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(image, 0, 0, size, size);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    const result = segmenter.segment(canvas);
    const mask = result.categoryMask;
    if (mask) {
      const classes = mask.getAsUint8Array();
      // Classes: 0 background, 1 hair, 2 body skin, 3 face skin, 4 clothes, 5 other.
      for (let i = 0; i < classes.length; i += 3) {
        const cls = classes[i];
        if (cls !== 3 && cls !== 4) continue;
        const rgb: Rgb = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];
        if (cls === 3) attire.skin.push(rgb);
        else attire.clothes.push(rgb);
      }
      mask.close();
    }
    result.close();
    attire.frames += 1;
    if (attire.frames >= 8) {
      const outcome = evaluateAttire({ skin: attire.skin.slice(0, 20_000), clothes: attire.clothes.slice(0, 20_000) });
      attire = null;
      send({ type: "attire", result: outcome });
    }
  } catch {
    attire = null;
    send({ type: "attire", result: {
      verdict: "no-person", garments: [], shirts: [], blazers: [],
      reason: "The outfit check could not run on this device.",
    } });
  }
}

function finishCalibration() {
  if (!calibration) return;
  const c = calibration;
  calibration = null;
  const ok = c.yaw.length >= 6 && c.gx.length >= 6;
  if (ok) {
    baseline = {
      yaw: median(c.yaw), pitch: median(c.pitch), gazeX: median(c.gx), gazeY: median(c.gy),
      neck: c.neck.length >= 3 ? median(c.neck) : null, shoulderWidth: c.width.length >= 3 ? median(c.width) : null,
      tiltDeg: c.tilt.length >= 3 ? median(c.tilt) : null,
    };
    calibrated = true;
  }
  send({ type: "calibrated", ok });
}

type Request =
  | { type: "init" }
  | { type: "calibrate"; durationMs: number }
  | { type: "attire" }
  | { type: "frame"; image: Frame; ts: number; atMs: number };

self.onmessage = async (event: MessageEvent<Request>) => {
  const request = event.data;
  if (request.type === "init") {
    try {
      fileset = await loadFileset();
      const options = {
        runningMode: "VIDEO" as const, numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
      };
      const response = await fetch(MODEL_URL);
      if (!response.ok) throw new Error("Unable to download Face Landmarker");
      const model = new Uint8Array(await response.arrayBuffer());
      if (hasHardwareGraphics()) {
        try {
          detector = await FaceLandmarker.createFromOptions(fileset, { ...options, baseOptions: { modelAssetBuffer: model, delegate: "GPU" } });
          useGpu = true;
        } catch {
          // SIMD CPU inference also supports browsers without a usable GPU delegate.
        }
      }
      detector ??= await FaceLandmarker.createFromOptions(fileset, { ...options, baseOptions: { modelAssetBuffer: model, delegate: "CPU" } });
      send({ type: "ready" });
      void loadPose(fileset);
    } catch {
      send({ type: "error" });
    }
    return;
  }
  if (request.type === "calibrate") {
    calibration = { until: 0, durationMs: request.durationMs, yaw: [], pitch: [], gx: [], gy: [], neck: [], width: [], tilt: [] };
    return;
  }
  if (request.type === "attire") {
    attire = { frames: 0, skin: [], clothes: [] };
    return;
  }

  const { image, ts, atMs } = request;
  try {
    if (!detector) throw new Error("Face Landmarker is unavailable");
    const aspectRatio = "displayWidth" in image ? image.displayWidth / image.displayHeight : image.width / image.height;
    const result = detector.detectForVideo(image, ts);
    const landmarks = result.faceLandmarks[0];
    const categories = result.faceBlendshapes[0]?.categories ?? [];
    const nose = landmarks?.[1];
    const blendshapes = Object.fromEntries(categories.map(({ categoryName, score }) => [categoryName, score]));
    const cues = classifyFaceCues(landmarks, aspectRatio, blendshapes);
    const headPose = landmarks ? headPoseFromMatrix(result.facialTransformationMatrixes?.[0]?.data) : undefined;
    // The worker and the page have different clocks, so the window is measured on the frame timestamps.
    if (calibration && calibration.until === 0) calibration.until = ts + calibration.durationMs;
    if (calibration && headPose && cues.gaze) {
      calibration.yaw.push(headPose.yaw);
      calibration.pitch.push(headPose.pitch);
      calibration.gx.push(cues.gaze.x);
      calibration.gy.push(cues.gaze.y);
    }
    const { posture, motion } = updatePose(image, ts, aspectRatio);
    if (calibration && ts >= calibration.until) finishCalibration();
    const gaze = eyeContact(headPose, cues.gaze, baseline);
    let lighting;
    if (landmarks && ts >= nextLightAt) {
      nextLightAt = ts + 1000;
      const xs = landmarks.map((p) => p.x);
      const ys = landmarks.map((p) => p.y);
      lighting = measureLighting(image, { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) });
    }
    if (attire) await sampleAttire(image);
    send({
      type: "frame",
      sample: {
        atMs,
        face: Boolean(landmarks),
        centered: Boolean(nose && Math.abs(nose.x - 0.5) <= 0.18 && Math.abs(nose.y - 0.5) <= 0.24),
        blendshapes,
        faceCues: {
          eyeContact: smoothEyeContact(cues.eyeContact, ts),
          headTilt: smoothHeadTilt(cues.headTilt, ts),
          faceDirection: smoothFaceDirection(cues.faceDirection, ts),
          facePosition: smoothFacePosition(cues.facePosition, ts),
        },
        shoulders,
        headAlignment,
        headPose,
        onCamera: gaze.onCamera,
        gazeOffsetDeg: gaze.offsetDeg,
        posture,
        motion,
        expression: landmarks ? expressionReading(blendshapes) : undefined,
        lighting,
        calibrated,
      },
    });
  } catch {
    send({ type: "error" });
  } finally {
    image.close();
  }
};
