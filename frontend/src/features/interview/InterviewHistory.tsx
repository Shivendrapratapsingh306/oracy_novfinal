"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { listInterviews, type InterviewSummary } from "@/services/api";
import { formatInterviewTime } from "./InterviewReportPanel";

/** Small inline trend line for one metric across sessions (oldest to newest). */
function Trend({ label, values, unit = "", better }: { label: string; values: (number | null)[]; unit?: string; better: "up" | "down" | "range" }) {
  const points = values.filter((value): value is number => value != null);
  if (points.length < 2) return (
    <div className="rounded-xl border border-line bg-card p-4"><p className="text-xs text-mute">{label}</p><p className="mt-1 text-sm text-mute">Needs 2+ interviews</p></div>
  );
  const min = Math.min(...points);
  const max = Math.max(...points);
  const w = 160;
  const h = 40;
  const path = points.map((value, i) => `${i ? "L" : "M"}${(i * w) / (points.length - 1)} ${h - 4 - ((value - min) / Math.max(1, max - min)) * (h - 8)}`).join(" ");
  const change = points[points.length - 1] - points[0];
  const good = better === "up" ? change > 0 : better === "down" ? change < 0 : Math.abs(points[points.length - 1] - 140) < Math.abs(points[0] - 140);
  return (
    <div className="rounded-xl border border-line bg-card p-4">
      <p className="text-xs text-mute">{label}</p>
      <p className="mt-1 font-display text-2xl tabular-nums">{points[points.length - 1]}{unit}
        <span className={`ml-2 text-xs ${good ? "text-emerald-700" : "text-amber-700"}`}>{change > 0 ? "+" : ""}{Math.round(change * 10) / 10}</span></p>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 h-10 w-full" aria-hidden><path d={path} fill="none" stroke="#285FE8" strokeWidth="2" /></svg>
    </div>
  );
}

export function InterviewHistory() {
  const [sessions, setSessions] = useState<InterviewSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    listInterviews().then((data) => setSessions(data.sessions)).catch((reason: Error) => setError(reason.message));
  }, []);

  if (error) return <p className="text-sm text-red-700">{error}</p>;
  if (!sessions) return <p className="text-sm text-mute">Loading your interviews…</p>;
  if (!sessions.length) return (
    <p className="text-sm text-mute">No completed interviews yet. <Link href="/interview" className="text-cobalt underline-offset-4 hover:underline">Start your first one</Link>; it will appear here with its full report.</p>
  );
  const oldestFirst = [...sessions].reverse();
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Trend label="Overall practice score" values={oldestFirst.map((s) => s.overall)} better="up" />
        <Trend label="Eye contact" values={oldestFirst.map((s) => s.eye_contact_percent)} unit="%" better="up" />
        <Trend label="Fillers per 100 words" values={oldestFirst.map((s) => s.fillers_per_100_words)} better="down" />
        <Trend label="Pace (wpm)" values={oldestFirst.map((s) => s.wpm)} better="range" />
      </div>
      <ul className="mt-4 divide-y divide-line">
        {sessions.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-sm font-medium text-ink">{s.role}</p>
              <p className="text-xs text-mute">{new Date(s.started_at).toLocaleString()} · {formatInterviewTime(s.duration_ms)} · {s.interviewer === "realtime" ? "AI voice" : "offline interviewer"}</p>
            </div>
            <div className="flex items-center gap-3">
              {s.overall != null && <span className="rounded-full bg-cobalt/10 px-3 py-1 text-sm font-medium text-cobalt">{s.overall}/100</span>}
              <Link href={`/interview/report?id=${encodeURIComponent(s.id)}`} className="rounded-full border border-line px-4 py-2 text-sm hover:border-cobalt">View report</Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
