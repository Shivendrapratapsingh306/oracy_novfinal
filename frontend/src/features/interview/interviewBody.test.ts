import { describe, expect, it } from "vitest";
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import { countOscillations, DEFAULT_BASELINE, expressionReading, eyeContact, headPoseFromMatrix, motionReading, postureReading, upperBody } from "./interviewBody";
import { createHintScheduler, pickHint } from "./liveHints";
import { summarizeSecond } from "./interviewVision";
import type { VisionFrame } from "./interviewProtocol";

function rotationY(deg: number) {
  const r = (deg * Math.PI) / 180;
  // Column-major 4x4: rotation about the vertical axis.
  return [Math.cos(r), 0, -Math.sin(r), 0, 0, 1, 0, 0, Math.sin(r), 0, Math.cos(r), 0, 0, 0, 0, 1];
}

function pose(points: Record<number, [number, number]>): NormalizedLandmark[] {
  return Array.from({ length: 33 }, (_, i) => {
    const p = points[i];
    return p ? { x: p[0], y: p[1], z: 0, visibility: 0.99 } : { x: 0, y: 0, z: 0, visibility: 0 };
  });
}

const upright = pose({ 0: [0.5, 0.35], 7: [0.42, 0.37], 8: [0.58, 0.37], 11: [0.35, 0.6], 12: [0.65, 0.6], 15: [0.4, 0.95], 16: [0.6, 0.95] });
const slouched = pose({ 0: [0.5, 0.5], 7: [0.42, 0.52], 8: [0.58, 0.52], 11: [0.35, 0.6], 12: [0.65, 0.6] });

describe("head pose and eye contact", () => {
  it("reads yaw from the transformation matrix", () => {
    expect(Math.abs(headPoseFromMatrix(rotationY(20))!.yaw)).toBeCloseTo(20, 0);
    expect(headPoseFromMatrix(rotationY(0))!.pitch).toBeCloseTo(0, 5);
  });
  it("is on camera near the calibrated baseline and off when turned away", () => {
    const base = { ...DEFAULT_BASELINE, yaw: 5, gazeX: 0.05 };
    expect(eyeContact({ yaw: 7, pitch: 2, roll: 0 }, { x: 0.08, y: 0 }, base).onCamera).toBe(true);
    expect(eyeContact({ yaw: 30, pitch: 0, roll: 0 }, { x: 0.05, y: 0 }, base).onCamera).toBe(false);
    expect(eyeContact({ yaw: 5, pitch: 0, roll: 0 }, { x: 0.35, y: 0 }, base).onCamera).toBe(false);
    expect(eyeContact(undefined, null, base).onCamera).toBeNull();
  });
});

describe("posture and movement", () => {
  it("detects upright and slouched sitting", () => {
    const body = upperBody(upright, 16 / 9)!;
    const base = { ...DEFAULT_BASELINE, neck: body.neck, shoulderWidth: body.shoulderWidth };
    expect(postureReading(body, base).upright).toBe(true);
    const bent = postureReading(upperBody(slouched, 16 / 9)!, base);
    expect(bent.upright).toBe(false);
    expect(bent.slouchRatio).toBeLessThan(0.78);
  });
  it("measures wrist speed and hand-to-face", () => {
    const before = upperBody(upright, 1)!;
    const moved = upperBody(pose({ 0: [0.5, 0.35], 7: [0.42, 0.37], 8: [0.58, 0.37], 11: [0.35, 0.6], 12: [0.65, 0.6], 15: [0.48, 0.4], 16: [0.6, 0.95] }), 1)!;
    const reading = motionReading(before, moved, 250, 1);
    expect(reading.wristSpeed).toBeGreaterThan(1.6);
    expect(reading.handToFace).toBe(true);
  });
  it("counts nods from a pitch series", () => {
    expect(countOscillations([0, 8, 0, 8, 0])).toBe(2);
    expect(countOscillations([0, 1, 2, 1, 0])).toBe(0);
  });
  it("describes expressions without emotion labels", () => {
    expect(expressionReading({ mouthSmileLeft: 0.6, mouthSmileRight: 0.6 })).toMatchObject({ smile: true, neutral: false });
    expect(expressionReading({})).toMatchObject({ neutral: true, smile: false });
  });
});

const frame = (overrides: Partial<VisionFrame>): VisionFrame => ({
  atMs: 0, face: true, centered: true, blendshapes: {}, faceCues: { eyeContact: "camera", headTilt: "straight", faceDirection: "forward", facePosition: "centered" },
  shoulders: "level", headAlignment: "centered", onCamera: true, gazeOffsetDeg: 3, calibrated: true, ...overrides,
});

describe("one-second summary and hints", () => {
  it("builds a compact vision message the backend accepts", () => {
    const frames = Array.from({ length: 30 }, (_, i) => frame({ atMs: 1000 + i * 33, onCamera: i % 3 !== 0,
      posture: i % 4 === 0 ? { shoulderTiltDeg: 2, slouchRatio: 1, lean: "neutral", upright: true } : undefined,
      expression: { smile: i < 10, browTension: false, lipPress: false, neutral: i >= 10, eyesClosed: i === 5 } }));
    const message = summarizeSecond(frames, 1);
    expect(message.eye_contact).toEqual({ observed: 30, on_camera: 20, away_events: 1 });
    expect(message.posture?.observed).toBe(8);
    expect(message.expression).toMatchObject({ smile: 10, blinks: 1 });
    expect(JSON.stringify(message).length).toBeLessThan(1800);
  });
  it("shows one hint at a time with cooldowns, never while the interviewer talks", () => {
    const away = Array.from({ length: 30 }, () => frame({ onCamera: false }));
    expect(pickHint({ nowMs: 0, candidateTurn: false, frames: away, recentFillers: 0 })).toBeNull();
    const hint = pickHint({ nowMs: 0, candidateTurn: true, frames: away, recentFillers: 0 });
    expect(hint?.id).toBe("eyes");
    const schedule = createHintScheduler();
    expect(schedule(hint, 0)).not.toBeNull();
    expect(schedule(hint, 5000)).toBeNull();
    expect(schedule({ id: "posture", text: "x" }, 2000)).toBeNull();
    expect(schedule({ id: "posture", text: "x" }, 6000)).not.toBeNull();
    expect(schedule(hint, 26000)).not.toBeNull();
  });
});
