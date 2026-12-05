"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Badge, Card, Notice } from "@/components/dashboard/ui";
import type { QuizQuestion } from "./questionBank";
import { recommendation, type AdaptiveQuiz } from "./adaptive";
import { loadMastery, saveMastery } from "@/lib/skillProfile";
import { MAX_WARNINGS, useProctor } from "./useProctor";
import { useVoiceGuard, useVoiceTest } from "./voice";
import { track } from "@/services/activity";

type Phase = "rules" | "live" | "done" | "terminated";
const SECONDS_PER_QUESTION = 60;

/** A proctored quiz: camera on, full screen, no tab switching, three warnings end it. */
export interface QuizStatus { warnings: number; answered: number; finished: boolean; score: number; terminated: boolean; reason?: string }

export function QuizRoom({ quiz: fixedQuiz, adaptive, onExit, stream, strict = false, onStatus, startLabel = "Allow camera and start" }: {
  quiz: QuizQuestion[]; onExit: () => void;
  /** Personalised mode: questions come one by one from the adaptive engine, based on the previous answers. */
  adaptive?: AdaptiveQuiz;
  /** Camera (and mic) already opened by the group room; the room keeps ownership of it. */
  stream?: MediaStream; strict?: boolean; onStatus?: (status: QuizStatus) => void; startLabel?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream>();
  const [phase, setPhase] = useState<Phase>("rules");
  const [error, setError] = useState("");
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [live, setLive] = useState<MediaStream>();
  // Adaptive mode: the list grows as the candidate answers; `reasons` says why each question was picked.
  const [adaptiveItems, setAdaptiveItems] = useState<{ quiz: QuizQuestion[]; reasons: string[] }>(() => {
    const first = adaptive?.next();
    return first ? { quiz: [first.question], reasons: [first.reason] } : { quiz: [], reasons: [] };
  });
  const quiz = adaptive ? adaptiveItems.quiz : fixedQuiz;
  const total = adaptive ? adaptive.total : fixedQuiz.length;
  const [left, setLeft] = useState(total * SECONDS_PER_QUESTION);
  const savedRef = useRef(false);

  const stopCamera = useCallback(() => {
    if (!stream) streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = undefined;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }, [stream]);

  const finish = useCallback((next: Phase) => { stopCamera(); setPhase(next); }, [stopCamera]);

  /** Adaptive mode: score the current answer, update ability, and fetch the next personalised question. */
  function nextAdaptive(submit = false) {
    if (!adaptive) return;
    const current = quiz[index];
    adaptive.record(current, answers[index] === current.answer);
    const pick = submit ? null : adaptive.next();
    if (!pick) { finish("done"); return; }
    setAdaptiveItems((value) => ({ quiz: [...value.quiz, pick.question], reasons: [...value.reasons, pick.reason] }));
    setIndex((value) => value + 1);
  }

  // Save the learned ability per subject once, so the next quiz starts at the right level.
  useEffect(() => {
    if (!adaptive || savedRef.current || (phase !== "done" && phase !== "terminated") || !adaptive.attempts.length) return;
    savedRef.current = true;
    saveMastery(adaptive.mastery(loadMastery()));
  }, [phase, adaptive]);
  const proctor = useProctor(videoRef, phase === "live", () => finish("terminated"), strict);
  const voice = useVoiceTest(stream);
  useVoiceGuard(live, phase === "live", voice.profile, proctor.warn);

  useEffect(() => stopCamera, [stopCamera]);

  // Whole-quiz timer.
  useEffect(() => {
    if (phase !== "live") return;
    const timer = window.setInterval(() => setLeft((value) => value - 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);
  useEffect(() => { if (phase === "live" && left <= 0) finish("done"); }, [left, phase, finish]);

  // Report the result to the admin activity log once the quiz ends.
  useEffect(() => {
    if (phase !== "done" && phase !== "terminated") return;
    const correct = quiz.filter((q, i) => answers[i] === q.answer).length;
    track("quiz_completed", { score: correct, total: quiz.length, adaptive: Boolean(adaptive), terminated: phase === "terminated", warnings: proctor.warnings.length });
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // No copying the question text or opening the context menu during the quiz.
  useEffect(() => {
    if (phase !== "live") return;
    const block = (event: Event) => event.preventDefault();
    for (const name of ["contextmenu", "copy", "cut", "paste", "dragstart"]) document.addEventListener(name, block);
    return () => { for (const name of ["contextmenu", "copy", "cut", "paste", "dragstart"]) document.removeEventListener(name, block); };
  }, [phase]);

  async function begin() {
    setError("");
    try {
      let media = stream;
      if (!media) {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot open the camera. Use Chrome or Edge.");
        media = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: true });
      }
      streamRef.current = media;
      setLive(media);
      setPhase("live");
      await new Promise((resolve) => window.setTimeout(resolve, 50));
      if (videoRef.current) { videoRef.current.srcObject = media; await videoRef.current.play().catch(() => undefined); }
      await document.documentElement.requestFullscreen().catch(() => undefined);
    } catch (reason) {
      stopCamera();
      setError(reason instanceof DOMException && reason.name === "NotAllowedError"
        ? "Camera access was blocked. Allow the camera in the address bar, then try again."
        : reason instanceof Error ? reason.message : "The camera could not start.");
    }
  }

  const score = quiz.reduce((sum, item, i) => sum + (answers[i] === item.answer ? 1 : 0), 0);

  // Tell the group room (and so the proctor) how this person is doing.
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;
  useEffect(() => {
    onStatusRef.current?.({
      warnings: proctor.warnings.length, answered: Object.keys(answers).length, finished: phase === "done" || phase === "terminated",
      score, terminated: phase === "terminated", reason: proctor.warnings[proctor.warnings.length - 1]?.reason,
    });
  }, [proctor.warnings, answers, phase, score]);
  const mm = String(Math.max(0, Math.floor(left / 60))).padStart(2, "0");
  const ss = String(Math.max(0, left % 60)).padStart(2, "0");
  const question = quiz[index];

  if (phase === "rules") {
    return (
      <Card className="mx-auto max-w-2xl p-6">
        <h2 className="font-display text-3xl">Proctored quiz</h2>
        <p className="mt-2 text-sm text-ink/70">{total} questions, {SECONDS_PER_QUESTION} seconds each. Read the rules before you start.</p>
        {adaptive && (
          <div className="mt-3"><Notice tone="info">Personalised quiz: each next question depends on your previous answer and on the skills in your resume. Right answer → harder question, wrong answer → easier one. You cannot go back to a previous question.</Notice></div>
        )}
        <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-ink/80">
          <li>Your camera stays on and the quiz runs in full screen. Checks happen on your device; nothing is recorded or uploaded.</li>
          <li>Switching tabs, leaving full screen, leaving the window, looking away from the screen, a second person, or no face in view gives a warning.</li>
          <li>A mobile phone in the camera view (for example to photograph a question) gives a warning.</li>
          <li><strong>{MAX_WARNINGS} warnings and the quiz is terminated.</strong></li>
          <li>Sit in good light, face the screen, and keep your phone away.</li>
        </ul>
        <div className="mt-5 rounded-xl border border-line p-4 text-sm">
          <p className="font-medium">Voice check (required)</p>
          <p className="mt-1 text-ink/70">Talking or another voice during the quiz gives a warning. First stay silent for 2 seconds, then read aloud: “I will answer every question on my own.”</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="outline" disabled={voice.step === "quiet" || voice.step === "speak"} onClick={() => void voice.start()}>
              {voice.step === "done" ? "Test again" : voice.step === "idle" ? "Start voice check" : "Try again"}
            </Button>
            <span className="h-2 w-40 overflow-hidden rounded bg-line"><span className="block h-full bg-cobalt transition-all" style={{ width: `${Math.round(voice.level * 100)}%` }} /></span>
            <span className="text-xs text-mute">
              {voice.step === "quiet" ? "Stay silent…" : voice.step === "speak" ? "Now read the sentence aloud…" : voice.step === "done" ? "Voice recorded ✓" : ""}
            </span>
          </div>
          {voice.error && <p className="mt-2 text-bad">{voice.error}</p>}
        </div>
        {error && <div className="mt-4"><Notice tone="bad">{error}</Notice></div>}
        <div className="mt-6 flex gap-3"><Button disabled={!voice.profile} onClick={() => void begin()}>{startLabel}</Button><Button variant="ghost" onClick={onExit}>Cancel</Button></div>
      </Card>
    );
  }

  if (phase === "terminated" || phase === "done") {
    return (
      <Card className="mx-auto max-w-2xl p-6">
        <h2 className="font-display text-3xl">{phase === "terminated" ? "Quiz terminated" : "Quiz complete"}</h2>
        {phase === "terminated" && <div className="mt-3"><Notice tone="bad">You reached {MAX_WARNINGS} warnings, so the quiz was ended.</Notice></div>}
        <p className="mt-4 text-lg">Score: <strong>{score} / {adaptive ? adaptive.total : quiz.length}</strong> {phase === "terminated" && <span className="text-sm text-ink/60">(answers given before termination)</span>}</p>
        {proctor.warnings.length > 0 && (
          <ul className="mt-3 list-disc pl-5 text-sm text-ink/70">{proctor.warnings.map((w) => <li key={w.at}>{w.reason}</li>)}</ul>
        )}
        {adaptive && adaptive.attempts.length > 0 && <AdaptiveReport engine={adaptive} />}
        <ol className="mt-5 space-y-4">
          {quiz.map((item, i) => (
            <li key={item.id} className="rounded-xl border border-line p-4">
              <p className="font-medium">{i + 1}. {item.q}</p>
              <p className="mt-2 text-sm"><span className={answers[i] === item.answer ? "text-ok" : "text-bad"}>Your answer: {answers[i] === undefined || answers[i] < 0 ? "not answered" : item.options[answers[i]]}</span></p>
              {answers[i] !== item.answer && <p className="text-sm text-ink/80">Correct: {item.options[item.answer]}</p>}
              <p className="mt-1 text-xs text-mute">{item.subject} · {item.topic} · {item.level}</p>
            </li>
          ))}
        </ol>
        <div className="mt-6"><Button onClick={onExit}>Back to questionnaire</Button></div>
      </Card>
    );
  }

  return (
    <div className="select-none">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Badge tone="neutral">Question {index + 1} of {total}</Badge>
        {adaptive && <Badge tone="ok">Personalised</Badge>}
        <Badge tone={left < 60 ? "bad" : "neutral"}>{mm}:{ss}</Badge>
        <Badge tone={proctor.warnings.length ? "warn" : "ok"}>Warnings {proctor.warnings.length}/{MAX_WARNINGS}</Badge>
        {!proctor.visionReady && !proctor.visionError && <span className="text-xs text-mute">Loading camera checks…</span>}
      </div>
      {proctor.visionError && <div className="mb-3"><Notice tone="info">{proctor.visionError}</Notice></div>}
      {proctor.debug && <p className="mb-3 font-mono text-xs text-mute">{proctor.debug}</p>}
      {proctor.notice && (
        <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad">
          <span><strong>Warning {proctor.warnings.length}/{MAX_WARNINGS}:</strong> {proctor.notice} {proctor.remaining} left before the quiz ends.</span>
          <button type="button" className="underline" onClick={proctor.clearNotice}>OK</button>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
        <Card className="p-6">
          <p className="text-xs uppercase tracking-wide text-mute">{question.subject} · {question.topic} · {question.level}</p>
          {adaptive && adaptiveItems.reasons[index] && <p className="mt-1 text-xs text-cobalt">Why this question: {adaptiveItems.reasons[index]}</p>}
          <h2 className="mt-2 font-display text-2xl leading-snug">{question.q}</h2>
          <div className="mt-5 space-y-3" role="radiogroup" aria-label="Answer options">
            {question.options.map((option, i) => (
              <button
                key={option} type="button" role="radio" aria-checked={answers[index] === i}
                onClick={() => setAnswers((value) => ({ ...value, [index]: i }))}
                className={`block w-full rounded-xl border px-4 py-3 text-left text-sm transition ${answers[index] === i ? "border-cobalt bg-cobalt/10" : "border-line bg-card hover:border-cobalt"}`}
              >
                <span className="mr-2 font-mono text-mute">{String.fromCharCode(65 + i)}.</span>{option}
              </button>
            ))}
          </div>
          {adaptive ? (
            <div className="mt-6 flex gap-3">
              {index < total - 1
                ? <Button disabled={answers[index] === undefined} onClick={() => nextAdaptive()}>Next</Button>
                : <Button disabled={answers[index] === undefined} onClick={() => nextAdaptive(true)}>Submit quiz</Button>}
              <Button variant="ghost" onClick={() => setAnswers((value) => ({ ...value, [index]: -1 }))}>{answers[index] === -1 ? "Skipped (counts as wrong)" : "Skip"}</Button>
            </div>
          ) : (
          <div className="mt-6 flex gap-3">
            <Button variant="outline" disabled={index === 0} onClick={() => setIndex((value) => value - 1)}>Previous</Button>
            {index < quiz.length - 1
              ? <Button onClick={() => setIndex((value) => value + 1)}>Next</Button>
              : <Button onClick={() => finish("done")}>Submit quiz</Button>}
          </div>
          )}
        </Card>
        <aside className="space-y-3">
          <div className="overflow-hidden rounded-2xl border border-line bg-ink">
            <video ref={videoRef} className="aspect-[4/3] w-full -scale-x-100 object-cover" autoPlay playsInline muted aria-label="Your camera (proctoring)" />
          </div>
          <p className="text-xs text-mute">Camera is checked on your device only. Keep your face in view and your phone away.</p>
        </aside>
      </div>
    </div>
  );
}

/** Results of the adaptive quiz: level per subject (from the IRT ability score) and what to study next. */
function AdaptiveReport({ engine }: { engine: AdaptiveQuiz }) {
  const report = engine.report();
  return (
    <div className="mt-5 rounded-xl border border-line p-4">
      <p className="font-medium">Your level by subject</p>
      <ul className="mt-3 space-y-2 text-sm">
        {report.map((r) => (
          <li key={r.subject} className="flex flex-wrap items-center gap-2">
            <span className="w-44 font-medium">{r.subject}</span>
            <Badge tone={r.level === "Advanced" ? "ok" : r.level === "Beginner" ? "bad" : "warn"}>{r.level}</Badge>
            <span className="text-ink/70">{r.correct}/{r.asked} correct · ability {r.theta > 0 ? "+" : ""}{r.theta}</span>
            {r.fromResume && <span className="text-xs text-mute">(on your resume)</span>}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-ink/80">{recommendation(report)}</p>
    </div>
  );
}
