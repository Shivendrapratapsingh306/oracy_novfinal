import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { ExpressionReading, HeadPose, MotionReading, PostureReading } from "./interviewProtocol";

/** Head yaw / pitch / roll in degrees from MediaPipe's 4x4 column-major facial transformation matrix. */
export function headPoseFromMatrix(data: number[] | undefined): HeadPose | undefined {
  if (!data || data.length < 16) return undefined;
  const r = (row: number, col: number) => data[col * 4 + row];
  const deg = 180 / Math.PI;
  return {
    yaw: Math.atan2(r(0, 2), r(2, 2)) * deg,
    pitch: Math.asin(Math.max(-1, Math.min(1, -r(1, 2)))) * deg,
    roll: Math.atan2(r(1, 0), r(1, 1)) * deg,
  };
}

/** Iris position inside each eye, normalised by eye width / height (0,0 = centre). */
export interface RawGaze { x: number; y: number }

export interface Baseline {
  yaw: number;
  pitch: number;
  gazeX: number;
  gazeY: number;
  /** Vertical ear-to-shoulder distance in shoulder widths when sitting upright. */
  neck: number | null;
  shoulderWidth: number | null;
  /** Shoulder tilt while sitting naturally upright (some people sit a little angled to the camera). */
  tiltDeg: number | null;
}

export const DEFAULT_BASELINE: Baseline = { yaw: 0, pitch: 0, gazeX: 0, gazeY: 0, neck: null, shoulderWidth: null, tiltDeg: null };

const HEAD_LIMIT_DEG = 12;
const GAZE_LIMIT_X = 0.13;
const GAZE_LIMIT_Y = 0.24;

/**
 * Calibrated eye-contact estimate. True when the head and the irises are close to where they were
 * while the candidate looked at the camera during calibration.
 */
export function eyeContact(pose: HeadPose | undefined, gaze: RawGaze | null, baseline: Baseline) {
  if (!pose || !gaze) return { onCamera: null, offsetDeg: null };
  const dyaw = pose.yaw - baseline.yaw;
  const dpitch = pose.pitch - baseline.pitch;
  const dgx = gaze.x - baseline.gazeX;
  const dgy = gaze.y - baseline.gazeY;
  const onCamera = Math.abs(dyaw) <= HEAD_LIMIT_DEG && Math.abs(dpitch) <= HEAD_LIMIT_DEG &&
    Math.abs(dgx) <= GAZE_LIMIT_X && Math.abs(dgy) <= GAZE_LIMIT_Y;
  // Rough conversion: a quarter eye-width of iris travel is about 30 degrees of eye rotation.
  const offsetDeg = Math.hypot(dyaw, dpitch) + Math.hypot(dgx * 120, dgy * 60);
  return { onCamera, offsetDeg: Math.round(offsetDeg * 10) / 10 };
}

const NOSE = 0;
const LEFT_EAR = 7;
const RIGHT_EAR = 8;
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;

const visible = (point: NormalizedLandmark | undefined, min = 0.6): point is NormalizedLandmark =>
  Boolean(point && (point.visibility ?? 1) >= min && point.x >= -0.05 && point.x <= 1.05 && point.y >= -0.05 && point.y <= 1.05);

export interface UpperBody {
  shoulderWidth: number;
  neck: number | null;
  shoulderMid: { x: number; y: number };
  nose: { x: number; y: number } | null;
  wrists: { x: number; y: number }[];
  tiltDeg: number;
}

/** Extracts upper-body geometry in image coordinates corrected for aspect ratio. */
export function upperBody(landmarks: NormalizedLandmark[] | undefined, aspectRatio: number): UpperBody | null {
  const left = landmarks?.[LEFT_SHOULDER];
  const right = landmarks?.[RIGHT_SHOULDER];
  if (!visible(left, 0.65) || !visible(right, 0.65)) return null;
  const width = Math.hypot((left.x - right.x) * aspectRatio, left.y - right.y);
  if (width < 0.08) return null;
  const leftEar = landmarks?.[LEFT_EAR];
  const rightEar = landmarks?.[RIGHT_EAR];
  const shoulderMid = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
  const ears = [leftEar, rightEar].filter((ear) => visible(ear, 0.5)) as NormalizedLandmark[];
  const earY = ears.length ? ears.reduce((sum, ear) => sum + ear.y, 0) / ears.length : null;
  const nose = landmarks?.[NOSE];
  const wrists = [landmarks?.[LEFT_WRIST], landmarks?.[RIGHT_WRIST]]
    .filter((wrist) => visible(wrist, 0.5)) as NormalizedLandmark[];
  return {
    shoulderWidth: width,
    neck: earY == null ? null : (shoulderMid.y - earY) / width,
    shoulderMid,
    nose: visible(nose, 0.5) ? { x: nose.x, y: nose.y } : null,
    wrists: wrists.map((wrist) => ({ x: wrist.x, y: wrist.y })),
    tiltDeg: Math.abs(Math.atan2(left.y - right.y, Math.abs(left.x - right.x) * aspectRatio)) * 180 / Math.PI,
  };
}

/** Posture compared with the calibrated upright baseline (or typical values when not calibrated). */
export function postureReading(body: UpperBody, baseline: Baseline): PostureReading {
  const uprightNeck = baseline.neck ?? 0.55;
  const slouchRatio = body.neck == null ? 1 : Math.max(0, body.neck / uprightNeck);
  const widthRatio = baseline.shoulderWidth ? body.shoulderWidth / baseline.shoulderWidth : 1;
  const lean = widthRatio > 1.15 ? "in" : widthRatio < 0.87 ? "back" : "neutral";
  const slouching = body.neck != null && slouchRatio < 0.78;
  return {
    shoulderTiltDeg: Math.round(body.tiltDeg * 10) / 10,
    slouchRatio: Math.round(slouchRatio * 100) / 100,
    lean,
    upright: Math.abs(body.tiltDeg - (baseline.tiltDeg ?? 0)) <= 10 && !slouching,
  };
}

/** Movement between two pose readings `dtMs` apart. */
export function motionReading(previous: UpperBody | null, current: UpperBody, dtMs: number, aspectRatio: number): MotionReading {
  const unit = current.shoulderWidth;
  const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot((a.x - b.x) * aspectRatio, a.y - b.y) / unit;
  const seconds = Math.max(0.05, dtMs / 1000);
  let wristSpeed = 0;
  if (previous && previous.wrists.length && current.wrists.length === previous.wrists.length) {
    wristSpeed = current.wrists.reduce((sum, wrist, index) => sum + distance(wrist, previous.wrists[index]), 0) /
      current.wrists.length / seconds;
  }
  const sway = previous ? distance(current.shoulderMid, previous.shoulderMid) / seconds : 0;
  const handToFace = Boolean(current.nose && current.wrists.some((wrist) => distance(wrist, current.nose!) < 0.6));
  return {
    wristSpeed: Math.round(Math.min(wristSpeed, 20) * 100) / 100,
    sway: Math.round(Math.min(sway, 20) * 100) / 100,
    handToFace,
    handsVisible: current.wrists.length > 0,
  };
}

const pair = (shapes: Record<string, number>, name: string) =>
  ((shapes[`${name}Left`] ?? 0) + (shapes[`${name}Right`] ?? 0)) / 2;

/** Observable facial movements from blendshapes. Descriptive only: never an emotion label. */
export function expressionReading(shapes: Record<string, number>): ExpressionReading {
  const smile = pair(shapes, "mouthSmile") > 0.35;
  const browTension = pair(shapes, "browDown") > 0.35;
  const lipPress = pair(shapes, "mouthPress") > 0.4;
  const eyesClosed = pair(shapes, "eyeBlink") > 0.5;
  return { smile, browTension, lipPress, eyesClosed, neutral: !smile && !browTension && !lipPress && (shapes.jawOpen ?? 0) < 0.5 };
}

/** Counts back-and-forth head movements (nods on pitch, shakes on yaw) in a short series of angles. */
export function countOscillations(values: number[], minSwingDeg = 4): number {
  let direction = 0;
  let pivot = values[0];
  let swings = 0;
  for (const value of values.slice(1)) {
    const delta = value - pivot;
    if (Math.abs(delta) < minSwingDeg) continue;
    const next = Math.sign(delta);
    if (direction !== 0 && next !== direction) swings += 1;
    direction = next;
    pivot = value;
  }
  return Math.ceil(swings / 2);
}
