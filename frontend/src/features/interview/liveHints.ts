import type { InterviewMetrics, VisionFrame } from "./interviewProtocol";

/** Gentle live coaching hints. At most one is shown, each topic has a cooldown, and nothing shows while the interviewer talks. */
export interface Hint { id: string; text: string }

export interface HintInputs {
  nowMs: number;
  candidateTurn: boolean;
  /** Recent vision frames (about the last 3 seconds). */
  frames: VisionFrame[];
  metrics?: InterviewMetrics;
  recentFillers: number;
}

const COOLDOWN_MS = 20_000;
const MIN_GAP_MS = 4_000;

export function pickHint(input: HintInputs): Hint | null {
  if (!input.candidateTurn) return null;
  const { frames, metrics } = input;
  const eyes = frames.filter((frame) => frame.onCamera !== null);
  const away = eyes.length >= 20 && eyes.filter((frame) => frame.onCamera === false).length / eyes.length > 0.7;
  const posed = frames.filter((frame) => frame.posture);
  const slouching = posed.length >= 6 && posed.filter((frame) => frame.posture!.slouchRatio < 0.78).length / posed.length > 0.7;
  const moved = frames.filter((frame) => frame.motion);
  const fidgety = moved.length >= 6 && moved.filter((frame) => frame.motion!.wristSpeed > 1.6).length / moved.length > 0.5;
  const noFace = frames.length >= 20 && frames.filter((frame) => !frame.face).length / frames.length > 0.8;
  const backlit = frames.some((frame) => frame.lighting?.backlit);

  const candidates: Hint[] = [];
  if (noFace) candidates.push({ id: "framing", text: "Move back into the camera view" });
  if (metrics?.pace_band === "too-fast" && metrics.rolling_wpm) candidates.push({ id: "pace-fast", text: `Slow down a little (${metrics.rolling_wpm} wpm)` });
  if (metrics?.pace_band === "too-slow" && metrics.rolling_wpm && metrics.words.length) candidates.push({ id: "pace-slow", text: "Keep the answer flowing; plan your next point" });
  if (input.recentFillers >= 2) candidates.push({ id: "fillers", text: "Try a short pause instead of “um”" });
  if (away) candidates.push({ id: "eyes", text: "Look at the camera" });
  if (slouching) candidates.push({ id: "posture", text: "Sit up a little" });
  if (fidgety) candidates.push({ id: "hands", text: "Rest your hands for a moment" });
  if (metrics?.volume_dbfs != null && metrics.volume_dbfs < -38 && metrics.words.length) candidates.push({ id: "volume", text: "Speak up slightly" });
  if (metrics?.pitch?.monotone && metrics.words.length >= 8) candidates.push({ id: "pitch", text: "Vary your tone on key points" });
  if (backlit) candidates.push({ id: "light", text: "Light is behind you; face a light source" });
  return candidates[0] ?? null;
}

/** Keeps hints calm: a minimum gap between hints and a cooldown per topic. */
export function createHintScheduler() {
  const lastShown = new Map<string, number>();
  let lastAny = -Infinity;
  return (hint: Hint | null, nowMs: number): Hint | null => {
    if (!hint) return null;
    if (nowMs - lastAny < MIN_GAP_MS) return null;
    if (nowMs - (lastShown.get(hint.id) ?? -Infinity) < COOLDOWN_MS) return null;
    lastShown.set(hint.id, nowMs);
    lastAny = nowMs;
    return hint;
  };
}
