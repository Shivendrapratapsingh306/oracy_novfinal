import { countOscillations } from "./interviewBody";
import type { AttireResult, VisionFrame, VisionWorkerMessage } from "./interviewProtocol";

export type VisionReading = VisionFrame & { fps: number };
type PendingFrame = { type: "frame"; ts: number; atMs: number; image: VideoFrame | ImageBitmap };

export interface VisionController {
  stop: () => void;
  /** Look-at-the-camera calibration; resolves true when a baseline was recorded. */
  calibrate: (durationMs?: number) => Promise<boolean>;
  /** On-device outfit colour check over the next few frames. */
  checkAttire: () => Promise<AttireResult>;
  /** Where one-second summaries go (the interview socket), or null before the interview starts. */
  setSink: (send: ((event: object) => void) | null) => void;
}

const FIDGET_SPEED = 1.6; // shoulder widths per second

/** Builds the one-second "vision" message the backend expects (numbers only). */
export function summarizeSecond(frames: VisionFrame[], awayEvents: number) {
  const count = frames.length;
  const faceCount = frames.filter((frame) => frame.face).length;
  const shapeMean = (...names: string[]) => frames.reduce((sum, frame) => sum +
    names.reduce((total, name) => total + (frame.blendshapes[name] ?? 0), 0) / names.length, 0) / count;
  const presence = (measured: (frame: VisionFrame) => boolean, aligned: (frame: VisionFrame) => boolean) => {
    const observed = frames.filter(measured);
    return { observed: observed.length, aligned: observed.filter(aligned).length };
  };
  const eyes = frames.filter((frame) => frame.onCamera !== null);
  const offsets = frames.map((frame) => frame.gazeOffsetDeg).filter((value): value is number => value !== null);
  const posed = frames.filter((frame) => frame.posture);
  const moved = frames.filter((frame) => frame.motion);
  const expressive = frames.filter((frame) => frame.expression);
  const yaw = frames.map((frame) => frame.headPose?.yaw).filter((value): value is number => value != null);
  const pitch = frames.map((frame) => frame.headPose?.pitch).filter((value): value is number => value != null);
  let blinks = 0;
  expressive.forEach((frame, index) => {
    if (frame.expression!.eyesClosed && !expressive[index - 1]?.expression!.eyesClosed) blinks += 1;
  });
  const lighting = frames.find((frame) => frame.lighting)?.lighting;
  const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
  return {
    type: "vision", at_ms: Math.round(frames[Math.floor(count / 2)].atMs), frames: count,
    face_ratio: round(faceCount / count, 3),
    centered_ratio: round(frames.filter((frame) => frame.centered).length / count, 3),
    blink: round(shapeMean("eyeBlinkLeft", "eyeBlinkRight"), 3), brow_raise: round(shapeMean("browInnerUp"), 3),
    mouth_open: round(shapeMean("jawOpen"), 3),
    presence: {
      framing: presence((frame) => frame.face && frame.faceCues.facePosition !== "no-face", (frame) => frame.faceCues.facePosition === "centered"),
      gaze: presence((frame) => frame.onCamera !== null, (frame) => frame.onCamera === true),
      shoulders: presence((frame) => ["level", "left-high", "right-high"].includes(frame.shoulders), (frame) => frame.shoulders === "level"),
      head: presence((frame) => frame.face && frame.faceCues.headTilt !== "no-face", (frame) => frame.faceCues.headTilt === "straight"),
    },
    eye_contact: { observed: eyes.length, on_camera: eyes.filter((frame) => frame.onCamera).length, away_events: Math.min(5, awayEvents) },
    gaze_offset_deg: offsets.length ? round(Math.min(180, offsets.reduce((a, b) => a + b, 0) / offsets.length), 1) : null,
    posture: posed.length ? {
      observed: posed.length,
      upright: posed.filter((frame) => frame.posture!.upright).length,
      slouched: posed.filter((frame) => frame.posture!.slouchRatio < 0.78).length,
      lean_in: posed.filter((frame) => frame.posture!.lean === "in").length,
      lean_back: posed.filter((frame) => frame.posture!.lean === "back").length,
      shoulder_tilt_deg: round(Math.min(90, posed.reduce((sum, frame) => sum + frame.posture!.shoulderTiltDeg, 0) / posed.length), 1),
    } : undefined,
    motion: moved.length ? {
      observed: moved.length,
      energy: round(Math.min(20, moved.reduce((sum, frame) => sum + frame.motion!.wristSpeed, 0) / moved.length)),
      fidget_frames: moved.filter((frame) => frame.motion!.wristSpeed > FIDGET_SPEED).length,
      hand_to_face_frames: moved.filter((frame) => frame.motion!.handToFace).length,
      nods: Math.min(10, countOscillations(pitch)),
      shakes: Math.min(10, countOscillations(yaw)),
      sway: round(Math.min(20, moved.reduce((sum, frame) => sum + frame.motion!.sway, 0) / moved.length)),
    } : undefined,
    expression: expressive.length ? {
      observed: expressive.length,
      smile: expressive.filter((frame) => frame.expression!.smile).length,
      neutral: expressive.filter((frame) => frame.expression!.neutral).length,
      brow_tension: expressive.filter((frame) => frame.expression!.browTension).length,
      lip_press: expressive.filter((frame) => frame.expression!.lipPress).length,
      blinks: Math.min(10, blinks),
    } : undefined,
    lighting: lighting ? { face_luma: Math.max(0, Math.min(1, lighting.faceLuma)), backlit: lighting.backlit } : undefined,
  };
}

export function startInterviewVision(
  video: HTMLVideoElement,
  elapsed: () => number,
  enabled: () => boolean,
  onFrame: (frame: VisionReading) => void,
  onError: () => void,
  onReady?: () => void,
): VisionController {
  const worker = new Worker(new URL("./interviewVision.worker.ts", import.meta.url));
  const interval = 1000 / 30;
  let stopped = false;
  let ready = false;
  let inFlight = false;
  let copying = false;
  let pending: PendingFrame | undefined;
  let nextFrame = 0;
  let lastVideoTime = -1;
  let callback = 0;
  let frames: VisionFrame[] = [];
  let recentTimes: number[] = [];
  let sink: ((event: object) => void) | null = null;
  let awaySince: number | null = null;
  let awayCounted = false;
  let awayEvents = 0;
  let calibrationWaiter: ((ok: boolean) => void) | null = null;
  let attireWaiter: ((result: AttireResult) => void) | null = null;
  const readyTimeout = window.setTimeout(fail, 45_000);

  function flush() {
    if (!frames.length) return;
    if (sink) sink(summarizeSecond(frames, awayEvents));
    awayEvents = 0;
    frames = [];
  }

  function trackLookAways(frame: VisionFrame) {
    // A look-away counts once when the eyes stay off camera for more than two seconds.
    if (frame.onCamera === false) {
      awaySince ??= frame.atMs;
      if (!awayCounted && frame.atMs - awaySince > 2000) {
        awayEvents += 1;
        awayCounted = true;
      }
    } else if (frame.onCamera === true) {
      awaySince = null;
      awayCounted = false;
    }
  }

  function schedule() {
    callback = typeof video.requestVideoFrameCallback === "function"
      ? video.requestVideoFrameCallback(capture)
      : requestAnimationFrame(capture);
  }

  function capture(now: number) {
    if (stopped) return;
    schedule();
    if (copying || !enabled() || video.readyState < 2 || video.currentTime === lastVideoTime || now + 2 < nextFrame) return;
    nextFrame = nextFrame && now - nextFrame < interval ? nextFrame + interval : now + interval;
    lastVideoTime = video.currentTime;
    const ts = performance.now();
    const atMs = elapsed();
    if (typeof VideoFrame === "function") {
      try {
        offer({ type: "frame", image: new VideoFrame(video, { timestamp: Math.round(ts * 1000) }), ts, atMs });
        return;
      } catch {
        // Use a resized bitmap when this browser cannot wrap the camera frame directly.
      }
    }
    copying = true;
    const resizeWidth = Math.min(video.videoWidth, 640);
    const resizeHeight = Math.round(video.videoHeight * resizeWidth / video.videoWidth);
    createImageBitmap(video, { resizeWidth, resizeHeight }).then((image) => {
      offer({ type: "frame", image, ts, atMs });
    }).catch(fail).finally(() => { copying = false; });
  }

  function offer(frame: PendingFrame) {
    if (stopped || !enabled()) {
      frame.image.close();
      return;
    }
    if (inFlight) {
      pending?.image.close();
      pending = frame;
      return;
    }
    inFlight = true;
    worker.postMessage(frame, [frame.image]);
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(readyTimeout);
    pending?.image.close();
    pending = undefined;
    flush();
    if (typeof video.cancelVideoFrameCallback === "function") video.cancelVideoFrameCallback(callback);
    else cancelAnimationFrame(callback);
    worker.terminate();
    calibrationWaiter?.(false);
    attireWaiter?.({ verdict: "no-person", reason: "Camera stopped.", garments: [], shirts: [], blazers: [] });
  }

  function fail() {
    if (stopped) return;
    stop();
    onError();
  }

  worker.onmessage = ({ data }: MessageEvent<VisionWorkerMessage>) => {
    if (stopped) return;
    if (data.type === "ready") {
      ready = true;
      window.clearTimeout(readyTimeout);
      schedule();
      onReady?.();
    }
    if (data.type === "error") fail();
    if (data.type === "calibrated") {
      calibrationWaiter?.(data.ok);
      calibrationWaiter = null;
    }
    if (data.type === "attire") {
      attireWaiter?.(data.result);
      attireWaiter = null;
    }
    if (data.type === "frame") {
      inFlight = false;
      if (pending) {
        const next = pending;
        pending = undefined;
        offer(next);
      }
      if (!enabled()) return;
      const sample = data.sample;
      if (frames.length && Math.floor(sample.atMs / 1000) !== Math.floor(frames[0].atMs / 1000)) flush();
      if (frames.length && sample.atMs < frames[frames.length - 1].atMs) frames = []; // the interview clock restarted
      frames.push(sample);
      trackLookAways(sample);
      recentTimes = recentTimes.filter((time) => time > performance.now() - 1000);
      recentTimes.push(performance.now());
      onFrame({ ...sample, fps: recentTimes.length });
    }
  };
  worker.onerror = fail;
  worker.postMessage({ type: "init" });

  return {
    stop,
    calibrate(durationMs = 4000) {
      if (!ready || stopped) return Promise.resolve(false);
      return new Promise((resolve) => {
        calibrationWaiter?.(false);
        calibrationWaiter = resolve;
        worker.postMessage({ type: "calibrate", durationMs });
        window.setTimeout(() => { if (calibrationWaiter === resolve) { calibrationWaiter = null; resolve(false); } }, durationMs + 4000);
      });
    },
    checkAttire() {
      if (!ready || stopped) return Promise.resolve({ verdict: "no-person", reason: "The camera is not ready yet.", garments: [], shirts: [], blazers: [] });
      return new Promise((resolve) => {
        attireWaiter = resolve;
        worker.postMessage({ type: "attire" });
        window.setTimeout(() => {
          if (attireWaiter === resolve) {
            attireWaiter = null;
            resolve({ verdict: "no-person", reason: "The outfit check took too long. Try again with better light.", garments: [], shirts: [], blazers: [] });
          }
        }, 30_000);
      });
    },
    setSink(send) {
      flush();
      sink = send;
      frames = [];
    },
  };
}
