"use client";

import type { ProctorWarning } from "@/features/questionnaire/useProctor";
import type { useVoiceTest } from "@/features/questionnaire/voice";
import { formatInterviewTime } from "../InterviewReportPanel";
import { integrity } from "./integrity";

type VoiceTest = ReturnType<typeof useVoiceTest>;

export const PROCTOR_RULES = [
  "The interview runs in full screen. Leaving full screen, switching tabs or apps, or clicking outside the window is a warning.",
  "You cannot leave the page, go back, refresh or open links until you press End interview.",
  "Keep your face in view, close enough to the camera, and look at the screen. Looking away (sideways, up or down) for 5 seconds in a row is a warning.",
  "Only you may be in view and heard. Another person, another voice, a mobile phone, a book or notes, or another laptop is a warning.",
  "Camera and microphone stay on. Typing, copy and paste, screenshots and developer tools are warnings; right-click is blocked.",
  "Only one screen may be connected.",
  "Serious rules (phone, another person, another laptop or screen, developer tools) count as two warnings.",
  "A small camera picture is saved with each warning as evidence for the reviewer.",
];

/** Pre-interview system check: rules, voice sample, single screen, consent. */
export function ProctorCheck({ voice, secondScreen, agreed, setAgreed, maxWarnings }: {
  voice: VoiceTest; secondScreen: boolean; agreed: boolean; setAgreed: (value: boolean) => void; maxWarnings: number;
}) {
  return (
    <div className="rounded-2xl border border-line bg-card p-5 text-sm">
      <h2 className="font-display text-2xl">Proctored interview</h2>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-ink/80">
        {PROCTOR_RULES.map((rule) => <li key={rule}>{rule}</li>)}
        <li><strong>{maxWarnings} warnings and the interview is ended automatically.</strong></li>
      </ul>
      <div className="mt-4 rounded-xl bg-cobalt/5 p-3">
        <p className="font-medium text-ink">1. Voice check</p>
        <p className="mt-1 text-ink/70">Stay silent for 2 seconds, then read aloud: “I will answer every question on my own.” Your voice sample lets us tell your voice from another one.</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="button" className="rounded-full border border-line px-4 py-1.5 hover:border-cobalt disabled:opacity-50"
            disabled={voice.step === "quiet" || voice.step === "speak"} onClick={() => void voice.start()}>
            {voice.step === "done" ? "Test again" : voice.step === "idle" ? "Start voice check" : "Try again"}
          </button>
          <span className="h-2 w-32 overflow-hidden rounded bg-line"><span className="block h-full bg-cobalt transition-all" style={{ width: `${Math.round(voice.level * 100)}%` }} /></span>
          <span className="text-ink/70">{voice.step === "quiet" ? "Stay silent…" : voice.step === "speak" ? "Now read the sentence aloud…" : voice.step === "done" ? "Voice recorded ✓" : ""}</span>
        </div>
        {voice.error && <p className="mt-2 text-bad">{voice.error}</p>}
      </div>
      <p className={`mt-3 rounded-xl p-3 ${secondScreen ? "bg-red-50 text-red-800" : "bg-cobalt/5 text-ink/80"}`}>
        <span className="font-medium">2. Screens:</span> {secondScreen ? "A second screen is connected. Disconnect it to start." : "One screen ✓"}
      </p>
      <label className="mt-3 flex items-start gap-3 text-ink/80">
        <input type="checkbox" className="mt-1 accent-cobalt" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
        <span><span className="font-medium">3.</span> I agree to these rules. Checks run on this device; the list of warnings and a small picture for each warning are saved with my report.</span>
      </label>
    </div>
  );
}

/** Integrity score and the list of rule breaks, shown with the report. */
export function ProctorSummary({ warnings, terminated }: { warnings: (Pick<ProctorWarning, "code" | "reason"> & { at_ms: number; snapshot?: string | null })[]; terminated: boolean }) {
  const summary = integrity(warnings, terminated);
  const tone = summary.band === "High" ? "text-emerald-700" : summary.band === "Medium" ? "text-amber-700" : "text-red-700";
  return (
    <section aria-label="Proctoring" className="mb-6 rounded-2xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl">Proctoring and integrity</h2>
          <p className="text-sm text-mute">Rule checks during the interview</p>
        </div>
        <p><span className="font-display text-5xl">{summary.score}</span><span className="text-mute"> /100 </span><strong className={tone}>{summary.band} integrity</strong></p>
      </div>
      {terminated && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">The interview was ended automatically because the warning limit was reached.</p>}
      {warnings.length === 0 ? <p className="mt-3 text-sm text-ink/80">No rule was broken.</p> : (
        <ul className="mt-3 space-y-1 text-sm">
          {warnings.map((w, i) => (
            <li key={i} className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {w.snapshot && <img src={w.snapshot} alt={`Camera at warning ${i + 1}`} className="h-12 w-16 rounded object-cover" />}
              <span><span className="mr-2 font-mono text-xs text-mute">{formatInterviewTime(w.at_ms)}</span>{w.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
