import { useCallback, useEffect, useRef, useState } from "react";

/** What the voice test learned about this person and this room. */
export interface VoiceProfile { noise: number; pitch: number }

const MIN_PITCH = 70, MAX_PITCH = 400;

function pitchOf(buf: Float32Array, sampleRate: number): number {
  const minLag = Math.floor(sampleRate / MAX_PITCH), maxLag = Math.floor(sampleRate / MIN_PITCH);
  let energy = 0;
  for (let i = 0; i < buf.length; i++) energy += buf[i] * buf[i];
  if (energy < 1e-6) return 0;
  let best = 0, bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < buf.length; i += 2) sum += buf[i] * buf[i + lag];
    if (sum > best) { best = sum; bestLag = lag; }
  }
  return best / energy > 0.3 && bestLag ? sampleRate / bestLag : 0;
}

/** Reads loudness and pitch from the audio track of a stream, on this device only. */
export function openMeter(stream: MediaStream) {
  const tracks = stream.getAudioTracks();
  if (!tracks.length) return null;
  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(new MediaStream(tracks));
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  return {
    read() {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      return { rms, pitch: rms > 0.01 ? pitchOf(buf, ctx.sampleRate) : 0 };
    },
    close() { source.disconnect(); void ctx.close().catch(() => undefined); },
  };
}

const median = (values: number[]) => values.length ? values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)] : 0;

/** Before the quiz: two seconds of silence (room noise), then four seconds of speaking (this person's voice). */
export function useVoiceTest(existing?: MediaStream) {
  const [step, setStep] = useState<"idle" | "quiet" | "speak" | "done" | "failed">("idle");
  const [level, setLevel] = useState(0);
  const [profile, setProfile] = useState<VoiceProfile | null>(null);
  const [error, setError] = useState("");
  const stopRef = useRef<() => void>();

  useEffect(() => () => stopRef.current?.(), []);

  const start = useCallback(async () => {
    setError(""); setProfile(null); setStep("quiet");
    let own: MediaStream | undefined;
    try {
      const stream = existing ?? (own = await navigator.mediaDevices.getUserMedia({ audio: true }));
      const meter = openMeter(stream);
      if (!meter) throw new Error("No microphone found. Allow the microphone and try again.");
      const noises: number[] = [], speech: number[] = [], pitches: number[] = [];
      const began = Date.now();
      const timer = window.setInterval(() => {
        const elapsed = Date.now() - began;
        const { rms, pitch } = meter.read();
        setLevel(Math.min(1, rms * 8));
        if (elapsed < 2000) noises.push(rms);
        else {
          setStep("speak");
          if (rms > 0.02) { speech.push(rms); if (pitch) pitches.push(pitch); }
        }
        if (elapsed >= 6000) {
          stopRef.current?.();
          if (speech.length < 8 || pitches.length < 6) {
            setError("We could not hear you clearly. Move closer to the microphone, read the sentence aloud and try again.");
            setStep("failed");
          } else {
            setProfile({ noise: median(noises), pitch: median(pitches) });
            setStep("done");
          }
        }
      }, 100);
      stopRef.current = () => {
        window.clearInterval(timer); meter.close(); own?.getTracks().forEach((track) => track.stop()); stopRef.current = undefined;
      };
    } catch (reason) {
      own?.getTracks().forEach((track) => track.stop());
      setError(reason instanceof DOMException && reason.name === "NotAllowedError"
        ? "Microphone access was blocked. Allow it in the address bar, then try again."
        : reason instanceof Error ? reason.message : "The microphone could not start.");
      setStep("failed");
    }
  }, [existing]);

  return { step, level, profile, error, start };
}

/**
 * During the quiz: warns when someone speaks for about a second. A voice whose pitch is far from the person's own
 * (from the voice test) is reported as another voice. A deterrent, not exact speaker identification.
 */
export interface VoiceGuardOptions {
  /** Only report a voice that is not the candidate's own (interviews, where the candidate is meant to talk). */
  otherVoiceOnly?: boolean;
  /** Relative pitch difference that counts as another voice (default 0.3). */
  otherVoiceRatio?: number;
  /** While this returns true nothing is reported (for example while the interviewer is speaking). */
  paused?: () => boolean;
  label?: string;
}

export function useVoiceGuard(stream: MediaStream | undefined, active: boolean, profile: VoiceProfile | null,
  onHeard: (reason: string, code: "talking" | "other_voice") => void, options: VoiceGuardOptions = {}) {
  const opts = useRef(options);
  opts.current = options;
  const heard = useRef(onHeard);
  heard.current = onHeard;
  useEffect(() => {
    if (!active || !stream || !profile) return;
    const meter = openMeter(stream);
    if (!meter) return;
    const limit = Math.max(profile.noise * 3, 0.02);
    let hits = 0;
    let strikes = 0;
    let pitches: number[] = [];
    const timer = window.setInterval(() => {
      const { otherVoiceOnly = false, otherVoiceRatio = 0.3, paused, label = "quiz" } = opts.current;
      if (paused?.()) { hits = 0; pitches = []; return; }
      const { rms, pitch } = meter.read();
      if (rms > limit) { hits += 1; if (pitch) pitches.push(pitch); } else hits = Math.max(0, hits - 1);
      if (hits >= 8) {
        const other = pitches.length >= 3 && Math.abs(median(pitches) - profile.pitch) / profile.pitch > otherVoiceRatio;
        hits = 0; pitches = [];
        // In interviews one odd reading can be the candidate's own intonation, so two in a row are needed.
        strikes = other ? strikes + 1 : 0;
        if (other && (!otherVoiceOnly || strikes >= 2)) { strikes = 0; heard.current("Another voice was heard.", "other_voice"); }
        else if (!other && !otherVoiceOnly) heard.current(`Talking was heard during the ${label}.`, "talking");
      }
      if (pitches.length > 40) pitches = pitches.slice(-20);
    }, 100);
    return () => { window.clearInterval(timer); meter.close(); };
  }, [active, stream, profile]);
}
