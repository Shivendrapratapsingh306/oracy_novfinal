import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { FaceCues } from "./interviewProtocol";

const NO_FACE = {
  eyeContact: "no-face", headTilt: "no-face", faceDirection: "no-face", facePosition: "no-face",
} as const;

// Corner, lid and iris-center landmark indexes for each eye in the camera image.
const EYES = [[33, 133, 159, 145, 468], [362, 263, 386, 374, 473]] as const;

type Point = Pick<NormalizedLandmark, "x" | "y">;

export type FaceCueReading = FaceCues & { gaze: { x: number; y: number } | null };

export function classifyFaceCues(landmarks: NormalizedLandmark[] | undefined, aspectRatio: number,
  blendshapes: Record<string, number>): FaceCueReading {
  if (!landmarks || !landmarks[454]) return { ...NO_FACE, gaze: null };

  const eyes = EYES.map(([start, end, top, bottom, iris]) => ({
    start: landmarks[start], end: landmarks[end], top: landmarks[top], bottom: landmarks[bottom], iris: landmarks[iris],
  }));
  const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const [firstEye, secondEye] = eyes.map((eye) => midpoint(eye.start, eye.end));
  const dx = (secondEye.x - firstEye.x) * aspectRatio;
  const dy = secondEye.y - firstEye.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.04) return { ...NO_FACE, gaze: null };

  // Project onto the eye line and its perpendicular to account for head roll.
  const horizontal = (point: Point, origin: Point) => ((point.x - origin.x) * aspectRatio * dx + (point.y - origin.y) * dy) / distance;
  const vertical = (point: Point, origin: Point) => ((point.y - origin.y) * dx - (point.x - origin.x) * aspectRatio * dy) / distance;
  const roll = Math.atan2(dy, dx) * 180 / Math.PI;
  const headTilt = Math.abs(roll) <= 8 ? "straight" : roll > 0 ? "left" : "right";
  const turn = horizontal(landmarks[1], midpoint(firstEye, secondEye)) / distance;
  const faceDirection = Math.abs(turn) <= 0.19 ? "forward" : turn > 0 ? "left" : "right";

  const faceX = midpoint(landmarks[234], landmarks[454]).x - 0.5;
  const faceY = midpoint(landmarks[10], landmarks[152]).y - 0.5;
  let facePosition: FaceCues["facePosition"] = "centered";
  if (Math.abs(faceX) / 0.14 >= Math.max(1, Math.abs(faceY) / 0.20)) facePosition = faceX > 0 ? "left" : "right";
  else if (Math.abs(faceY) > 0.20) facePosition = faceY > 0 ? "low" : "high";

  const eyeGaze = eyes.map((eye) => {
    const width = horizontal(eye.end, eye.start);
    const height = vertical(eye.bottom, eye.top);
    if (!eye.iris || width < 0.015 || height / width < 0.10) return null;
    return {
      x: horizontal(eye.iris, midpoint(eye.start, eye.end)) / width,
      y: vertical(eye.iris, midpoint(eye.top, eye.bottom)) / height,
    };
  });
  const [firstGaze, secondGaze] = eyeGaze;
  const blink = Math.max(blendshapes.eyeBlinkLeft ?? 0, blendshapes.eyeBlinkRight ?? 0);
  let eyeContact: FaceCues["eyeContact"] = "eyes-not-visible";
  let gaze: FaceCueReading["gaze"] = null;
  if (firstGaze && secondGaze && blink < 0.55 && Math.abs(firstGaze.x - secondGaze.x) < 0.30) {
    const gazeX = (firstGaze.x + secondGaze.x) / 2;
    const gazeY = (firstGaze.y + secondGaze.y) / 2;
    gaze = { x: gazeX, y: gazeY };
    eyeContact = faceDirection === "forward" && Math.abs(gazeX) <= 0.16 && Math.abs(gazeY) <= 0.26 ? "camera" : "away";
  }
  return { eyeContact, headTilt, faceDirection, facePosition, gaze };
}

export function smoothCue<T>(initial: T, delayMs: number) {
  let current = initial;
  let candidate = initial;
  let since = 0;
  let last = 0;
  return (next: T, atMs: number) => {
    if (atMs - last > 850) {
      current = initial;
      candidate = initial;
    }
    last = atMs;
    if (next !== candidate) {
      candidate = next;
      since = atMs;
    }
    if (atMs - since >= delayMs) current = candidate;
    return current;
  };
}
