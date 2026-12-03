import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { HeadAlignment, ShoulderAlignment } from "./interviewProtocol";

const LEFT_EAR = 7;
const RIGHT_EAR = 8;
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;

function visible(point: NormalizedLandmark | undefined): point is NormalizedLandmark {
  return Boolean(point && point.visibility >= 0.65 && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1);
}

export function classifyPosture(landmarks: NormalizedLandmark[] | undefined, aspectRatio: number): {
  shoulders: ShoulderAlignment;
  headAlignment: HeadAlignment;
} {
  const left = landmarks?.[LEFT_SHOULDER];
  const right = landmarks?.[RIGHT_SHOULDER];
  const outOfFrame = { shoulders: "out-of-frame", headAlignment: "out-of-frame" } as const;
  if (!visible(left) || !visible(right)) return outOfFrame;

  // Compare in image coordinates so a widescreen preview does not exaggerate shoulder tilt.
  const shoulderWidth = Math.abs(left.x - right.x);
  if (shoulderWidth < 0.09) return outOfFrame;
  const shoulderTilt = Math.atan2(Math.abs(left.y - right.y), shoulderWidth * aspectRatio);
  const higher = left.y < right.y ? left : right;
  // The camera preview mirrors the x axis.
  const shoulders = shoulderTilt <= 10 * Math.PI / 180 ? "level" :
    higher.x > (left.x + right.x) / 2 ? "left-high" : "right-high";

  const leftEar = landmarks?.[LEFT_EAR];
  const rightEar = landmarks?.[RIGHT_EAR];
  if (!visible(leftEar) || !visible(rightEar)) return { shoulders, headAlignment: "out-of-frame" };

  const headCenter = (leftEar.x + rightEar.x) / 2;
  const shoulderCenter = (left.x + right.x) / 2;
  const shift = (headCenter - shoulderCenter) / shoulderWidth;
  return { shoulders, headAlignment: Math.abs(shift) <= 0.19 ? "centered" : shift > 0 ? "left" : "right" };
}
