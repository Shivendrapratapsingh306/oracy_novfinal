"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/Button";
import { useSession } from "@/hooks/useSession";
import { saveAttireCheck, saveInterviewAnswers, saveInterviewTranscript, saveProctoring, type ResumeContext, type TranscriptTurn } from "@/services/api";
import { useProctor } from "@/features/questionnaire/useProctor";
import { useVoiceGuard, useVoiceTest } from "@/features/questionnaire/voice";
import { hasSecondScreen, SEVERE } from "./proctoring/integrity";
import { ProctorCheck, ProctorSummary } from "./proctoring/ProctorPanels";
import { useLockdown } from "./proctoring/useLockdown";
import { downloadReportPdf } from "./reportPdf";
import { track } from "@/services/activity";
import type { SavedAnswer } from "@/services/admin";
import { CameraCheck } from "./CameraCheck";
import { formatInterviewTime as timestamp, InterviewReportPanel } from "./InterviewReportPanel";
import { FeedbackCards, type FeedbackItem } from "./FeedbackCards";
import { InterviewPlanner, buildAsks, type Ask, type InterviewType } from "./interviewPlan";
import { evaluateWithNlp } from "./nlp/evaluateWithNlp";
import type { AttireResult, VisionFrame } from "./interviewProtocol";
import { createHintScheduler, pickHint, type Hint } from "./liveHints";
import { useCamera } from "./useCamera";
import { useInterviewSession } from "./useInterviewSession";
import { useOfflineInterviewer } from "./useOfflineInterviewer";
import { useRealtimeInterviewer } from "./useRealtimeInterviewer";

type Mode = "realtime" | "offline";

const pct = (part: number, whole: number) => (whole >= 10 ? Math.round((100 * part) / whole) : null);

function Gauge({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "adjust" | "idle" }) {
  const color = tone === "good" ? "text-emerald-700" : tone === "adjust" ? "text-amber-700" : "text-ink";
  return (
    <div className="rounded-xl border border-line bg-card px-4 py-3">
      <p className="text-xs text-mute">{label}</p>
      <p className={`mt-0.5 font-display text-2xl tabular-nums ${color}`}>{value}</p>
      {hint && <p className="text-xs text-mute">{hint}</p>}
    </div>
  );
}

function InterviewerTile({ speaking, listening, mode, caption, latencyMs }: {
  speaking: boolean; listening: boolean; mode: Mode; caption: string; latencyMs: number | null;
}) {
  return (
    <section aria-label="Interviewer" className="relative flex min-h-[300px] flex-col overflow-hidden rounded-2xl bg-gradient-to-b from-[#25344f] to-[#121a2a] text-white">
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <div className="relative grid place-items-center">
          {speaking && <span className="absolute h-36 w-36 animate-ping rounded-full bg-cobalt/30 motion-reduce:animate-none" aria-hidden />}
          <div className={`grid h-28 w-28 place-items-center rounded-full bg-gradient-to-br from-cobalt to-[#617891] font-display text-5xl shadow-lift transition-transform ${speaking ? "scale-105" : ""}`}>M</div>
        </div>
        <div className="text-center">
          <p className="font-medium">Maya · Interviewer</p>
          <p className="text-sm text-white/70" role="status">{speaking ? "Speaking…" : listening ? "Listening to you" : "…"}</p>
        </div>
      </div>
      <p className="min-h-[3.5rem] border-t border-white/10 bg-black/20 px-5 py-3 text-sm leading-relaxed text-white/90" aria-live="polite">{caption || " "}</p>
      <span className="absolute left-4 top-4 rounded-full bg-white/10 px-3 py-1 text-xs">
        {mode === "realtime" ? `Live AI voice${latencyMs != null ? ` · ${latencyMs} ms reply` : ""}` : "Offline interviewer"}
      </span>
    </section>
  );
}

const Captions = memo(function Captions({ turns }: { turns: TranscriptTurn[] }) {
  if (!turns.length) return <p className="text-sm text-mute">The conversation appears here.</p>;
  return (
    <ol className="max-h-72 space-y-2 overflow-y-auto pr-2 text-sm">
      {turns.map((turn, index) => (
        <li key={index} className={turn.speaker === "interviewer" ? "text-ink" : "text-ink/75"}>
          <span className="mr-2 font-mono text-xs text-mute">{timestamp(turn.at_ms)}</span>
          <span className="font-medium">{turn.speaker === "interviewer" ? "Maya" : "You"}:</span> {turn.text}
        </li>
      ))}
    </ol>
  );
});

export function LiveInterviewRoom({ role, resume, onExit }: { role: string; resume?: ResumeContext; onExit: () => void }) {
  const user = useSession();
  const camera = useCamera();
  const session = useInterviewSession(camera);
  const realtime = useRealtimeInterviewer();
  const offline = useOfflineInterviewer();
  const { state, report } = session;
  // Latest session values for timers and callbacks that outlive a render.
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const [calibrated, setCalibrated] = useState(false);
  const [attire, setAttire] = useState<AttireResult>();
  const [aiCoaching, setAiCoaching] = useState(false);
  const [type, setType] = useState<InterviewType>("mixed");
  const asks = useRef<Ask[]>([]);
  const currentAsk = useRef<Ask>();
  const pending = useRef("");
  const [current, setCurrent] = useState<Ask>();
  const [reveal, setReveal] = useState("");
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [showHints, setShowHints] = useState(true);
  const [mode, setMode] = useState<Mode>("offline");
  const [interviewerSpeaking, setInterviewerSpeaking] = useState(false);
  const [caption, setCaption] = useState("");
  const [turns, setTurns] = useState<TranscriptTurn[]>([]);
  const [hint, setHint] = useState<Hint | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const recentFrames = useRef<VisionFrame[]>([]);
  const longFrames = useRef<VisionFrame[]>([]);
  const scheduler = useMemo(() => createHintScheduler(), []);
  const questionIndex = useRef(-1);
  const speakingRef = useRef(false);
  const ended = useRef(false);
  const live = state === "live";

  // ---------- proctoring (same rules as the proctored quiz, plus a lockdown of the page) ----------
  const MAX_WARNINGS = 3;
  const voice = useVoiceTest();
  const [agreed, setAgreed] = useState(false);
  const [secondScreen, setSecondScreen] = useState(false);
  const [micStream, setMicStream] = useState<MediaStream>();
  const [terminated, setTerminated] = useState(false);
  const startedAt = useRef(0);
  const mayaQuietUntil = useRef(0);
  const terminateRef = useRef<() => void>(() => undefined);
  const snapshotCount = useRef(0);
  // Small evidence picture (160x120 JPEG, ~5 KB) for the first 10 warnings.
  const takeSnapshot = useCallback(() => {
    const video = camera.videoRef.current;
    if (!video || video.readyState < 2 || snapshotCount.current >= 10) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 160; canvas.height = 120;
    canvas.getContext("2d")?.drawImage(video, 0, 0, 160, 120);
    snapshotCount.current += 1;
    return canvas.toDataURL("image/jpeg", 0.6);
  }, [camera.videoRef]);
  const proctor = useProctor(camera.videoRef, live, () => terminateRef.current(), {
    maxWarnings: MAX_WARNINGS, awayMs: 5000, label: "interview", weights: SEVERE, extraObjects: true, snapshot: takeSnapshot,
  });
  useVoiceGuard(micStream, live, voice.profile, proctor.warn, {
    otherVoiceOnly: true, otherVoiceRatio: 0.4, label: "interview",
    // Maya's own voice from the speakers must not count as another voice.
    paused: () => speakingRef.current || performance.now() < mayaQuietUntil.current,
  });
  const lockdown = useLockdown(live, proctor.warn);
  const proctorLog = proctor.warnings.map((w) => ({ at_ms: Math.max(0, w.at - startedAt.current), code: w.code, reason: w.reason, snapshot: w.snapshot ?? null }));

  useEffect(() => {
    if (live) return;
    const check = () => setSecondScreen(hasSecondScreen());
    check();
    const timer = window.setInterval(check, 2000);
    return () => window.clearInterval(timer);
  }, [live]);

  useEffect(() => {
    if (live && !camera.cameraOn) proctor.warn("Your camera was turned off.", "camera_off");
  }, [live, camera.cameraOn]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!interviewerSpeaking) mayaQuietUntil.current = performance.now() + 1500;
  }, [interviewerSpeaking]);

  // Leave full screen once the interview is over.
  useEffect(() => {
    if ((state === "complete" || state === "idle") && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, [state]);

  // Answer marks in question order, for saving and for the PDF.
  const answerMarks: SavedAnswer[] = feedback.filter((item) => item.status === "done" && item.result?.available).slice().reverse()
    .map((item) => ({
      q: item.ask.q.slice(0, 600), kind: item.ask.kind, topic: item.ask.topic.slice(0, 80), score: item.result!.score ?? 0,
      verdict: item.result!.verdict ?? "", criteria: (item.result!.criteria ?? {}) as Record<string, number>,
      correct: (item.result!.correct ?? "").slice(0, 600), missing: (item.result!.missing ?? "").slice(0, 600),
    }));

  // Save the proctoring log with the report, for the organisation's review.
  useEffect(() => {
    if (state !== "complete" || !session.sessionId) return;
    if (answerMarks.length) void saveInterviewAnswers(session.sessionId, answerMarks.slice(0, 30)).catch(() => undefined);
    void saveProctoring(session.sessionId, {
      events: proctorLog.slice(0, 50), terminated, max_warnings: MAX_WARNINGS,
      voice_checked: Boolean(voice.profile), single_screen: !secondScreen,
    }).catch(() => undefined);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  // Start the camera as soon as the room opens so the check can run.
  useEffect(() => { void camera.start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep rolling windows of camera frames for live gauges and hints.
  useEffect(() => {
    const frame = camera.vision;
    if (!frame) return;
    const now = performance.now();
    const stamped = Object.assign({}, frame, { atMs: now });
    recentFrames.current = recentFrames.current.filter((item) => item.atMs > now - 3000).concat(stamped);
    longFrames.current = longFrames.current.filter((item) => item.atMs > now - 15000).concat(stamped);
  }, [camera.vision]);

  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => setElapsedMs(sessionRef.current.elapsed()), 500);
    return () => window.clearInterval(timer);
  }, [live]);

  const addTurn = useCallback((speaker: TranscriptTurn["speaker"], text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setTurns((current) => current.concat({ speaker, text: clean, at_ms: sessionRef.current.elapsed() }));
  }, []);

  /** Marks the answer with the trained NLP model (runs in the browser, no AI service). */
  const evaluateNow = useCallback((ask: Ask, answer: string): number | undefined => {
    const id = Date.now() + Math.random();
    try {
      const result = evaluateWithNlp(ask, answer);
      setFeedback((list) => [{ id, ask, status: "done" as const, result }, ...list]);
      return result.score;
    } catch {
      setFeedback((list) => [{ id, ask, status: "off" as const, result: { available: false, reason: "The answer could not be scored." } }, ...list]);
      return undefined;
    }
  }, []);

  // Realtime mode: the candidate's words since the last question are marked when the next question starts or the interview ends.
  const realtimeAnswer = useRef("");
  const flushRealtimeAnswer = useCallback(() => {
    const ask = currentAsk.current;
    const answer = realtimeAnswer.current.trim();
    realtimeAnswer.current = "";
    if (ask && answer.split(/\s+/).length >= 3) evaluateNow(ask, answer);
  }, [evaluateNow]);

  // Interviewer turn-taking drives the analysis: answers are measured only while the candidate has the floor.
  const onInterviewerSpeaking = useCallback((speaking: boolean) => {
    speakingRef.current = speaking;
    setInterviewerSpeaking(speaking);
    if (speaking) sessionRef.current.pauseAnswer();
    else sessionRef.current.beginAnswer();
  }, []);

  const onInterviewerText = useCallback((text: string, isQuestion: boolean) => {
    setCaption(text);
    addTurn("interviewer", text);
    const match = asks.current.find((item) => text.includes(item.q));
    if (match && match !== currentAsk.current) flushRealtimeAnswer();
    if (match) { currentAsk.current = match; setCurrent(match); setReveal(""); }
    if (isQuestion) {
      questionIndex.current += 1;
      sessionRef.current.question(text);
      if (!speakingRef.current) sessionRef.current.beginAnswer();
    }
  }, [addTurn, flushRealtimeAnswer]);

  const offlineStop = offline.stop;
  const realtimeDisconnect = realtime.disconnect;
  const endInterview = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    flushRealtimeAnswer();
    offlineStop();
    realtimeDisconnect();
    sessionRef.current.finish();
  }, [offlineStop, realtimeDisconnect, flushRealtimeAnswer]);
  terminateRef.current = () => { setTerminated(true); endInterview(); };

  // Live hints, refreshed twice a second.
  useEffect(() => {
    if (!live || !showHints) {
      setHint(null);
      return;
    }
    const timer = window.setInterval(() => {
      const current = sessionRef.current;
      const answer = current.answers[questionIndex.current];
      const recentFillers = (answer?.words ?? []).filter((word) => word.filler && word.start_ms > current.elapsed() - 15000).length;
      const next = scheduler(pickHint({
        nowMs: performance.now(), candidateTurn: !speakingRef.current, frames: recentFrames.current,
        metrics: current.latest, recentFillers,
      }), performance.now());
      if (next) {
        setHint(next);
        window.setTimeout(() => setHint((current) => (current?.id === next.id ? null : current)), 4000);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [live, showHints, scheduler]);

  // Save the conversation and outfit tip with the report.
  useEffect(() => {
    if (state !== "complete" || !session.sessionId) return;
    const candidateTurns = mode === "offline"
      ? Object.entries(session.answers).map(([index, answer]) => ({
        speaker: "candidate" as const, text: answer.words.map((word) => word.text).join(" "),
        at_ms: answer.words[0]?.start_ms ?? Number(index),
      }))
      : [];
    const all = turns.concat(candidateTurns).filter((turn) => turn.text).sort((a, b) => a.at_ms - b.at_ms).slice(0, 400);
    void saveInterviewTranscript(session.sessionId, all, mode).catch(() => undefined);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  async function startInterview() {
    // Full screen must be asked for inside the click, before anything is awaited.
    void lockdown.enterFullscreen();
    proctor.reset();
    snapshotCount.current = 0;
    setTerminated(false);
    startedAt.current = Date.now();
    ended.current = false;
    questionIndex.current = -1;
    asks.current = buildAsks(type, role, 10, resume?.questions);
    currentAsk.current = undefined;
    pending.current = "";
    realtimeAnswer.current = "";
    setFeedback([]);
    setCurrent(undefined);
    setReveal("");
    setTurns([]);
    setCaption("");
    await session.start(role, aiCoaching, resume, (sessionId, microphone) => {
      setMicStream(microphone);
      if (attire && attire.verdict !== "no-person") {
        void saveAttireCheck(sessionId, {
          verdict: attire.verdict, reason: attire.reason.slice(0, 300), undertone: attire.undertone ?? null,
          depth: attire.depth ?? null, garment_hex: attire.garments.slice(0, 3),
          shirts: attire.shirts.slice(0, 6), blazers: attire.blazers.slice(0, 6),
        }).catch(() => undefined);
      }
      void (async () => {
        const connected = await realtime.connect(sessionId, microphone, {
          onInterviewerSpeaking,
          onCandidateSpeaking: () => undefined,
          onInterviewerText: (text, final) => {
            if (!final) { setCaption(text); return; }
            onInterviewerText(text, /\?\s*$|\?["”']?\s*$/.test(text.trim()) || /\?/.test(text.slice(-80)));
          },
          onCandidateText: (text) => {
            addTurn("candidate", text);
            realtimeAnswer.current = `${realtimeAnswer.current} ${text}`;
          },
          onEnd: endInterview,
          onDrop: () => endInterview(),
        });
        if (connected) {
          setMode("realtime");
          return;
        }
        setMode("offline");
        // Personalised plan: intro, resume project and skills, topics weighted by resume and role,
        // and each next question adapted to the NLP score of the previous answer.
        const planner = new InterviewPlanner({ type, role, resume });
        const opening = planner.first();
        asks.current = [opening];
        let lastScore: number | undefined;
        offline.begin(role, [opening.say], {
          nextQuestion: () => {
            const next = planner.next(lastScore);
            lastScore = undefined;
            if (next) asks.current = [...asks.current, next];
            return next?.say ?? null;
          },
          onInterviewerSpeaking,
          onInterviewerText,
          answerWords: () => {
            const spoken = sessionRef.current.peekAnswerText().split(" ").filter(Boolean).length;
            return spoken || (sessionRef.current.answers[questionIndex.current]?.words ?? []).filter((word) => !word.filler).length;
          },
          onAnswerEnd: (movingOn) => {
            pending.current = `${pending.current} ${sessionRef.current.takeAnswerText()}`.trim();
            if (!movingOn) return;
            const ask = currentAsk.current;
            const answer = pending.current;
            pending.current = "";
            // Too short to mark counts as a weak answer, so the next question gets easier.
            lastScore = ask && answer.split(" ").length >= 3 ? evaluateNow(ask, answer) : 0;
          },
          level: () => sessionRef.current.level(),
          onEnd: endInterview,
        }, user?.name?.trim().split(/\s+/)[0]);
      })();
    });
  }

  function practiceAgain() {
    session.reset();
    proctor.reset();
    setTerminated(false);
    setTurns([]);
    setCaption("");
    void camera.start();
  }

  // ---------- live gauges ----------
  const frames = longFrames.current;
  const eyes = frames.filter((frame) => frame.onCamera !== null);
  const eyePct = pct(eyes.filter((frame) => frame.onCamera).length, eyes.length);
  const posed = frames.filter((frame) => frame.posture);
  const uprightPct = pct(posed.filter((frame) => frame.posture!.upright).length, posed.length);
  const expressive = frames.filter((frame) => frame.expression);
  const smilePct = pct(expressive.filter((frame) => frame.expression!.smile).length, expressive.length);
  const moved = frames.filter((frame) => frame.motion);
  const fidgetPct = pct(moved.filter((frame) => frame.motion!.wristSpeed > 1.6).length, moved.length);
  const metrics = session.latest;
  const answer = session.answers[questionIndex.current];
  const paceTone = metrics?.pace_band === "good" ? "good" : metrics?.pace_band ? "adjust" : "idle";
  const paceText = metrics?.pace_band === "too-fast" ? "Too fast" : metrics?.pace_band === "too-slow" ? "Too slow" : metrics?.pace_band === "good" ? "Good pace" : "";

  if (!user) {
    return (
      <main id="main" className="mx-auto max-w-3xl px-5 pb-20 pt-32 text-center">
        <h1 className="font-display text-4xl">Sign in to start your interview</h1>
        <p className="mt-3 text-ink/70">Your interviews and reports are saved to your account.</p>
        <div className="mt-6 flex justify-center gap-3"><Link className="rounded-full bg-cobalt px-5 py-3 text-white" href="/login">Sign in</Link><Link className="rounded-full border border-line px-5 py-3" href="/signup">Create account</Link></div>
      </main>
    );
  }

  return (
    <main id="main" className="mx-auto max-w-7xl px-5 pb-20 pt-28 sm:px-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-medium text-cobalt">{role}</p>
          <h1 className="font-display text-5xl text-ink">{report ? "Your interview report" : live ? "Live interview" : "Get ready"}</h1>
        </div>
        <div className="flex items-center gap-3">
          {live && <span className="rounded-full bg-red-600 px-3 py-1 font-mono text-xs text-white">● {timestamp(elapsedMs)}</span>}
          {live && <span className={`rounded-full px-3 py-1 text-xs font-medium ${proctor.strikes ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-900"}`}>Proctored · warnings {Math.min(proctor.strikes, MAX_WARNINGS)}/{MAX_WARNINGS}</span>}
          {!live && state !== "finishing" && <Button variant="ghost" onClick={() => { endInterview(); camera.stop(); onExit(); }}>Back to setup</Button>}
        </div>
      </header>

      {live && proctor.notice && (
        <div role="alert" className="sticky top-20 z-40 mb-4 flex items-start justify-between gap-3 rounded-xl bg-amber-100 p-4 text-sm text-amber-950 shadow-lift">
          <span><strong>Warning {Math.min(proctor.strikes, MAX_WARNINGS)}/{MAX_WARNINGS}:</strong> {proctor.notice} {proctor.remaining} left before the interview ends.</span>
          <button type="button" className="text-amber-900 underline" onClick={proctor.clearNotice}>OK</button>
        </div>
      )}
      {live && lockdown.blocked && <p role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-5 py-2 text-sm text-white shadow-lift">{lockdown.blocked}</p>}
      {live && proctor.visionError && <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{proctor.visionError}</p>}
      {live && proctor.debug && <p className="mb-4 font-mono text-xs text-mute">{proctor.debug}</p>}
      {live && !lockdown.fullscreen && (
        <div role="dialog" aria-modal="true" aria-label="Return to full screen" className="fixed inset-0 z-[60] grid place-items-center bg-ink/95 p-6 text-center text-white">
          <div className="max-w-md">
            <h2 className="font-display text-3xl">You left full screen</h2>
            <p className="mt-3 text-white/80">This counts as a warning. Return to full screen to continue, or end the interview to leave.</p>
            <div className="mt-6 flex justify-center gap-3">
              <Button onClick={() => void lockdown.enterFullscreen()}>Return to full screen</Button>
              <Button variant="outline" onClick={endInterview}>End interview</Button>
            </div>
          </div>
        </div>
      )}

      {state === "error" && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{session.error}</p>}

      {!report && (
        <div className={`grid gap-6 ${live || state === "finishing" ? "lg:grid-cols-2" : "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"}`}>
          {(live || state === "finishing") && (
            <InterviewerTile speaking={interviewerSpeaking} listening={live && !interviewerSpeaking} mode={mode} caption={caption} latencyMs={realtime.latencyMs} />
          )}
          <section aria-label="Your camera" className="overflow-hidden rounded-2xl border border-line bg-card">
            <div className="relative aspect-video bg-ink">
              <video ref={camera.videoRef} className="h-full w-full -scale-x-100 object-cover" autoPlay playsInline muted aria-label="Your camera preview" />
              {!camera.cameraOn && <div className="absolute inset-0 grid place-items-center text-sm text-white/80">{camera.starting ? "Opening camera…" : "Camera off"}</div>}
              {!live && camera.trackingReady && <span className="absolute left-1/2 top-3 h-3 w-3 -translate-x-1/2 rounded-full bg-red-500 ring-4 ring-red-500/30" title="Look here: near your camera lens" />}
              {mode === "offline" && live && offline.phase !== "idle" && (
                <div role="timer" aria-live="off" className={`absolute left-3 top-3 rounded-2xl px-4 py-2 text-white shadow-lift ${offline.phase === "think" ? "bg-amber-600/90" : "bg-cobalt/90"}`}>
                  <p className="text-[11px] uppercase tracking-wide">{offline.phase === "think" ? "Think" : "Speak your answer"}</p>
                  <p className="font-mono text-3xl leading-none">{offline.remaining}s</p>
                </div>
              )}
              {hint && <p role="status" className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-ink/85 px-4 py-2 text-sm text-white shadow-lift">{hint.text}</p>}
              {camera.vision && <span className="absolute right-3 top-3 rounded-full bg-ink/70 px-2 py-0.5 font-mono text-[11px] text-white">{camera.vision.fps} fps</span>}
            </div>
            {(live || state === "finishing") && (
              <div className="flex flex-wrap items-center gap-2 p-4">
                <label className="flex items-center gap-2 text-sm text-ink/80"><input type="checkbox" className="accent-cobalt" checked={showHints} onChange={(e) => setShowHints(e.target.checked)} /> Live hints</label>
                <span className="flex-1" />
                {mode === "offline" && live && <Button variant="outline" disabled={interviewerSpeaking} onClick={offline.next}>Done answering</Button>}
                {mode === "offline" && interviewerSpeaking && <Button variant="ghost" onClick={offline.skip}>Skip voice</Button>}
                <Button onClick={endInterview} disabled={state === "finishing"}>{state === "finishing" ? "Preparing report…" : "End interview"}</Button>
              </div>
            )}
          </section>

          {!live && state !== "finishing" && (
            <aside className="space-y-5">
              <CameraCheck camera={camera} attire={attire} setAttire={setAttire} calibrated={calibrated} setCalibrated={setCalibrated} />
              <ProctorCheck voice={voice} secondScreen={secondScreen} agreed={agreed} setAgreed={setAgreed} maxWarnings={MAX_WARNINGS} />
              <div className="rounded-2xl border border-line bg-card p-5">
                <p className="text-sm text-ink/75">Maya, your interviewer, talks with you in real time. Your video never leaves this browser: the server receives your microphone audio and number summaries of posture, eye contact and expressions.</p>
                <fieldset className="mt-4">
                  <legend className="text-sm font-medium text-ink">Interview type</legend>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {([["technical", "Technical"], ["behavioural", "Behavioural"], ["mixed", "Mixed"]] as const).map(([value, label]) => (
                      <label key={value} className={`cursor-pointer rounded-xl border px-3 py-2 text-center text-sm transition ${type === value ? "border-cobalt bg-cobalt/10 text-ink" : "border-line text-ink/70 hover:border-cobalt/50"}`}>
                        <input type="radio" name="interview-type" value={value} checked={type === value} onChange={() => setType(value)} className="sr-only" />
                        {label}
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-mute">10 personalised questions like a real interview: an introduction, your resume project, and technical questions only from the topics of the role you picked; each next question gets harder or easier based on how your last answer scored. Every answer is marked by our NLP model.</p>
                </fieldset>
                <label className="my-4 flex items-start gap-3 text-sm text-ink/80">
                  <input type="checkbox" className="mt-1 accent-cobalt" checked={aiCoaching} onChange={(event) => setAiCoaching(event.target.checked)} />
                  <span>Use AI coaching for my report (shares the transcript and measurements with the configured AI provider).</span>
                </label>
                <Button className="w-full" disabled={state === "starting" || !camera.cameraOn || !voice.profile || !agreed || secondScreen} onClick={() => void startInterview()}>
                  {state === "starting" ? "Connecting…" : "Start interview"}
                </Button>
                {(!voice.profile || !agreed || secondScreen) && <p className="mt-2 text-xs text-mute">Finish the proctoring check (voice, one screen, agree to the rules) to start.</p>}
                {!calibrated && camera.trackingReady && <p className="mt-2 text-xs text-mute">Tip: calibrate first for a more accurate eye-contact estimate.</p>}
              </div>
            </aside>
          )}
        </div>
      )}

      {(live || state === "finishing") && (
        <>
          <section aria-label="Live measurements" className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Gauge label="Pace" value={metrics?.rolling_wpm != null ? `${metrics.rolling_wpm}` : "—"} hint={paceText ? `${paceText} · wpm` : "words per minute"} tone={paceTone} />
            <Gauge label="Eye contact (15 s)" value={eyePct != null ? `${eyePct}%` : "—"} hint={calibrated ? "calibrated estimate" : "estimate"} tone={eyePct == null ? "idle" : eyePct >= 60 ? "good" : "adjust"} />
            <Gauge label="Upright posture" value={uprightPct != null ? `${uprightPct}%` : "—"} tone={uprightPct == null ? "idle" : uprightPct >= 70 ? "good" : "adjust"} />
            <Gauge label="Crutch words" value={answer ? `${answer.crutches}` : "0"} hint="like, basically…" tone={answer && answer.crutches >= 3 ? "adjust" : "idle"} />
            <Gauge label="Pitch" value={metrics?.pitch?.median_hz ? `${metrics.pitch.median_hz} Hz` : "—"} hint={metrics?.pitch?.range_st != null ? `${metrics.pitch.range_st} semitone range${metrics.pitch.monotone ? " · flat" : ""}` : "voice"} tone={metrics?.pitch?.monotone ? "adjust" : "idle"} />
            <Gauge label="Expression" value={smilePct != null ? `${smilePct}%` : "—"} hint={`smiling${fidgetPct != null && fidgetPct > 30 ? " · busy hands" : ""}`} />
          </section>
          <section className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div className="rounded-2xl border border-line bg-card p-5">
              <h2 className="mb-3 font-display text-2xl">Conversation</h2>
              <Captions turns={mode === "offline" ? turns.concat(answer?.words.length ? [{ speaker: "candidate", text: answer.words.map((word) => word.text).join(" "), at_ms: answer.words[0].start_ms }] : []) : turns} />
            </div>
            <div className="rounded-2xl border border-line bg-card p-5 text-sm">
              <h2 className="mb-3 font-display text-2xl">This answer</h2>
              {current && <p className="mb-2 text-xs uppercase tracking-wide text-mute">{current.topic}{current.level ? ` · ${current.level}` : ""}</p>}
              {reveal && <p className="mb-3 rounded-xl bg-cobalt/10 p-3 leading-relaxed" role="status">{reveal}</p>}
              <p>Tone: <strong className="capitalize">{answer?.tone?.tone?.label ?? "—"}</strong></p>
              <p className="mt-1">Volume: <strong>{metrics?.volume_dbfs != null ? `${metrics.volume_dbfs} dBFS` : "—"}</strong>{metrics?.volume_dbfs != null && metrics.volume_dbfs < -38 ? " (quiet)" : ""}</p>
              <p className="mt-1">Long pauses: <strong>{metrics?.rolling_pauses ?? "—"}</strong></p>
              {(answer?.grammar.length ?? 0) > 0 && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2">“{answer!.grammar[answer!.grammar.length - 1].original}” → <strong>“{answer!.grammar[answer!.grammar.length - 1].suggestion}”</strong></p>}
              {metrics?.speech_available === false && <p className="mt-2 text-red-700">The speech model is unavailable on the server.</p>}
              {session.speechIssue && <p className="mt-2 text-red-700">{session.speechIssue}</p>}
              <p className="mt-3 text-xs text-mute">Camera and voice signals are practice estimates, not judgements about you.</p>
            </div>
          </section>
        </>
      )}

      <FeedbackCards items={feedback} />

      {(report || (terminated && state === "complete")) && <ProctorSummary warnings={proctorLog} terminated={terminated} />}
      {report && <InterviewReportPanel report={report} attire={attire} onPracticeAgain={practiceAgain} onDownloadPdf={() => {
        downloadReportPdf({ candidate: { name: user.name, email: user.email }, role, date: new Date(startedAt.current || Date.now()), report,
          answers: answerMarks, proctoring: { events: proctorLog, terminated } });
        track("report_downloaded", { role });
      }} />}
    </main>
  );
}
