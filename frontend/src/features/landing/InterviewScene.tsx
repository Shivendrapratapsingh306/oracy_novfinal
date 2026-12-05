"use client";

import { useEffect, useRef, useState } from "react";
import { LogoMark } from "@/components/Logo";
import { PortraitArt } from "@/components/Portrait";

/**
 * Hero visual: a looping, animated mock interview in a video-call window, so the page says at a glance
 * "AI interview practice". Maya asks a question (typed out), the candidate answers (live transcript + mic bars),
 * live signals float around the window, then the answer gets a score. Pure SVG/CSS, no video file and no 3D library.
 * The window tilts in 3D toward the pointer on laptops; the floating cards sit at different depths.
 * Example content only: nothing is recorded.
 */
const SCRIPT = [
  {
    role: "Frontend Developer",
    q: "How does React decide when to re-render a component?",
    a: "When its state or props change. I memoise heavy children and keep state close to where it is used…",
    score: 8.6, verdict: "Strong", eye: 92, pace: 128, fillers: 1,
  },
  {
    role: "Data Scientist",
    q: "How would you handle an imbalanced dataset?",
    a: "First I'd check precision and recall instead of accuracy, then try class weights or SMOTE…",
    score: 7.9, verdict: "Good", eye: 88, pace: 141, fillers: 2,
  },
  {
    role: "Software Developer",
    q: "Tell me about a project you are proud of.",
    a: "In my final-year project I built an interview coach. I led the backend and cut response time by 40%…",
    score: 9.1, verdict: "Strong", eye: 95, pace: 132, fillers: 0,
  },
];

type Phase = "ask" | "answer" | "score";
const TIMES: Record<Phase, number> = { ask: 2600, answer: 3800, score: 2600 };

function useTyped(text: string, running: boolean, ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!running) { setN(text.length); return; }
    setN(0);
    const step = Math.max(12, ms / text.length);
    const id = window.setInterval(() => setN((v) => (v >= text.length ? v : v + 1)), step);
    return () => window.clearInterval(id);
  }, [text, running, ms]);
  return text.slice(0, n);
}

export function InterviewScene() {
  const box = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<Phase>("ask");
  const [animate, setAnimate] = useState(true);
  const [visible, setVisible] = useState(true);
  const [seconds, setSeconds] = useState(42);
  const item = SCRIPT[i];

  useEffect(() => { setAnimate(!window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.1 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // ask -> answer -> score -> next question, only while on screen.
  const running = animate && visible;
  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => {
      if (phase === "ask") setPhase("answer");
      else if (phase === "answer") setPhase("score");
      else { setPhase("ask"); setI((v) => (v + 1) % SCRIPT.length); }
    }, TIMES[phase]);
    return () => window.clearTimeout(id);
  }, [phase, running]);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const question = useTyped(item.q, running && phase === "ask", TIMES.ask - 700);
  const answer = useTyped(item.a, running && phase === "answer", TIMES.answer - 600);
  const showAnswer = phase !== "ask" || !animate;
  const showScore = phase === "score" || !animate;
  const mayaTalking = phase === "ask" && running;
  const youTalking = phase === "answer" && running;

  // 3D tilt toward the pointer (laptops only).
  function onMove(e: React.PointerEvent) {
    if (e.pointerType !== "mouse" || !animate || !tiltRef.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    tiltRef.current.style.transform = `rotateX(${(-y * 10).toFixed(2)}deg) rotateY(${(x * 14).toFixed(2)}deg)`;
  }
  function onLeave() { if (tiltRef.current) tiltRef.current.style.transform = "rotateX(6deg) rotateY(-10deg)"; }

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <div ref={box} onPointerMove={onMove} onPointerLeave={onLeave} className="relative mx-auto w-full max-w-[560px] select-none py-6 [perspective:1400px]"
      role="img" aria-label="Animated example of an ORACY mock interview: the AI interviewer asks a question, the candidate answers, and the answer is scored with eye contact and speaking pace">
      <div ref={tiltRef} className="relative [transform-style:preserve-3d] motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out"
        style={{ transform: "rotateX(6deg) rotateY(-10deg)" }}>
        {/* glow */}
        <div aria-hidden="true" className="absolute -inset-10 -z-10 rounded-[3rem] bg-cobalt/20 blur-3xl" style={{ transform: "translateZ(-80px)" }} />

        {/* the call window */}
        <div className="overflow-hidden rounded-[1.6rem] border border-line bg-card shadow-lift">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ef6b5f]" /><span className="h-2.5 w-2.5 rounded-full bg-[#f5bf4f]" /><span className="h-2.5 w-2.5 rounded-full bg-[#62c554]" />
            <span className="ml-3 truncate text-xs font-medium text-ink/70">Mock interview · <span className="text-ink">{item.role}</span></span>
            <span className="ml-auto flex items-center gap-1.5 rounded-full bg-bad/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-bad">
              <span className={`h-1.5 w-1.5 rounded-full bg-bad ${running ? "animate-pulse" : ""}`} />LIVE {mm}:{ss}
            </span>
          </div>

          <div className="relative grid gap-3 p-4 sm:p-5">
            {/* Maya */}
            <div className="flex items-start gap-3">
              <div className="relative shrink-0">
                <span className={`absolute inset-0 rounded-full bg-cobalt/30 ${mayaTalking ? "animate-ping" : "opacity-0"}`} aria-hidden="true" />
                <span className="relative grid h-11 w-11 place-items-center rounded-full bg-cobalt/10 ring-1 ring-cobalt/30"><LogoMark className="h-7 w-7" /></span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mute">Maya · AI interviewer</p>
                <p className="mt-1 min-h-[3.2rem] font-display text-[1.05rem] leading-snug text-ink sm:text-lg">
                  {question}{phase === "ask" && running && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-ink" />}
                </p>
              </div>
            </div>

            {/* candidate */}
            <div className="grid grid-cols-[1fr_auto] gap-3">
              <div className={`rounded-2xl border border-line bg-paper/60 p-3 transition-opacity duration-500 ${showAnswer ? "opacity-100" : "opacity-40"}`}>
                <div className="flex items-center gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-mute">You</p>
                  <span className="flex h-3 items-end gap-[2px]" aria-hidden="true">
                    {[5, 9, 6, 11, 7, 10, 4].map((h, k) => (
                      <i key={k} className="bar block w-[3px] rounded-full bg-cobalt" style={{ height: h, ["--i" as string]: k, animationPlayState: youTalking ? "running" : "paused" }} />
                    ))}
                  </span>
                </div>
                <p className="mt-1.5 min-h-[3.6rem] text-[13px] leading-relaxed text-ink/80">{showAnswer ? answer : "…"}</p>
              </div>
              <div className="relative h-[7.2rem] w-[5.8rem] overflow-hidden rounded-2xl border border-line">
                <PortraitArt landmarks />
                <span aria-hidden="true" className="absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-cobalt/40 to-transparent motion-safe:animate-[tile-scan_2.6s_ease-in-out_infinite_alternate]" />
              </div>
            </div>

            {/* score */}
            <div className={`flex items-center gap-4 rounded-2xl border border-cobalt/25 bg-cobalt/[0.06] p-3 transition-all duration-500 ${showScore ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}>
              <ScoreRing value={item.score} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">Answer score · {item.verdict}</p>
                <p className="text-xs text-ink/65">Marked by the NLP model: accuracy, depth, structure</p>
              </div>
            </div>
          </div>
        </div>

        {/* floating live signals at different depths */}
        <Chip className="-left-4 top-[26%] sm:-left-10" z={70} delay="0s" show={phase !== "ask" || !animate} label="Eye contact" value={`${item.eye}%`} />
        <Chip className="-right-3 top-[44%] sm:-right-8" z={110} delay="1.2s" show={phase !== "ask" || !animate} label="Pace" value={`${item.pace} wpm`} />
        <Chip className="-left-2 bottom-[9%] sm:-left-8" z={90} delay="2.1s" show={showScore} label="Filler words" value={String(item.fillers)} />
        <div className="pointer-events-none absolute -right-2 -top-3 rounded-full border border-line bg-card px-3 py-1.5 text-[11px] font-medium text-ink shadow-card sm:-right-6"
          style={{ transform: "translateZ(130px)" }}>
          ✓ Resume matched · 82%
        </div>
      </div>
    </div>
  );
}

function Chip({ label, value, className, z, delay, show }: { label: string; value: string; className: string; z: number; delay: string; show: boolean }) {
  return (
    <div className={`pointer-events-none absolute ${className} transition-opacity duration-500 ${show ? "opacity-100" : "opacity-0"}`} style={{ transform: `translateZ(${z}px)` }}>
      <div className="float rounded-2xl border border-line bg-card/95 px-3 py-2 shadow-lift" style={{ animationDelay: delay }}>
        <p className="text-[10px] uppercase tracking-[0.14em] text-mute">{label}</p>
        <p className="font-display text-lg leading-tight text-ink">{value}</p>
      </div>
    </div>
  );
}

function ScoreRing({ value }: { value: number }) {
  const c = 2 * Math.PI * 18;
  return (
    <svg viewBox="0 0 44 44" className="h-12 w-12 shrink-0 -rotate-90" aria-hidden="true">
      <circle cx="22" cy="22" r="18" fill="none" stroke="rgb(var(--c-line))" strokeWidth="4" />
      <circle cx="22" cy="22" r="18" fill="none" stroke="rgb(var(--c-cobalt))" strokeWidth="4" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - value / 10)} className="transition-[stroke-dashoffset] duration-700" />
      <text x="22" y="22" transform="rotate(90 22 22)" textAnchor="middle" dominantBaseline="central" className="fill-ink font-display text-[11px]">{value}</text>
    </svg>
  );
}
