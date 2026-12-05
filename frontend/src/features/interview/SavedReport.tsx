"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useIsClient, useSession } from "@/hooks/useSession";
import { getInterview, type TranscriptTurn } from "@/services/api";
import { formatInterviewTime, InterviewReportPanel } from "./InterviewReportPanel";
import type { AttireResult, InterviewReport } from "./interviewProtocol";
import type { ProctorCode } from "@/features/questionnaire/useProctor";
import { ProctorSummary } from "./proctoring/ProctorPanels";
import { downloadReportPdf } from "./reportPdf";
import { track } from "@/services/activity";
import type { SavedAnswer } from "@/services/admin";

interface SavedInterview {
  id: string;
  role: string;
  started_at: string;
  report: InterviewReport | null;
  transcript: TranscriptTurn[];
  attire: (Omit<AttireResult, "garments"> & { garment_hex: string[] }) | null;
  proctoring?: { events: { at_ms: number; code: ProctorCode; reason: string; snapshot?: string | null }[]; terminated: boolean } | null;
  answers?: SavedAnswer[];
}

export function SavedReport() {
  const id = useSearchParams().get("id") ?? "";
  const ready = useIsClient();
  const user = useSession();
  const [data, setData] = useState<SavedInterview>();
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user || !id) return;
    getInterview<SavedInterview>(id).then(setData).catch((reason: Error) => setError(reason.message));
  }, [user, id]);

  if (!ready) return null;
  if (!user) return <main className="mx-auto max-w-3xl px-5 pt-32 text-center"><p>Please <Link className="text-cobalt underline" href="/login">sign in</Link> to see your report.</p></main>;
  return (
    <main id="main" className="mx-auto max-w-6xl px-5 pb-20 pt-28 sm:px-8">
      <p className="mb-2 text-sm"><Link href="/dashboard/history" className="text-cobalt hover:underline">← Interview history</Link></p>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {!data && !error && <p className="text-sm text-mute">Loading report…</p>}
      {data && <>
        <h1 className="mb-1 font-display text-5xl">{data.role}</h1>
        <p className="mb-6 text-sm text-mute">{new Date(data.started_at).toLocaleString()}</p>
        {data.proctoring && <ProctorSummary warnings={data.proctoring.events} terminated={data.proctoring.terminated} />}
        {data.report ? <InterviewReportPanel report={data.report} attire={data.attire ? { ...data.attire, garments: data.attire.garment_hex } : undefined}
          onDownloadPdf={() => {
            downloadReportPdf({ candidate: { name: user.name, email: user.email }, role: data.role, date: new Date(data.started_at),
              report: data.report, answers: data.answers ?? [], proctoring: data.proctoring ?? null });
            track("report_downloaded", { role: data.role });
          }} /> :
          <p className="text-mute">This interview ended before a report was made.</p>}
        {data.transcript.length > 0 && <section className="mt-6 rounded-2xl border border-line bg-card p-5">
          <h2 className="mb-3 font-display text-2xl">Conversation</h2>
          <ol className="space-y-2 text-sm">{data.transcript.map((turn, i) => <li key={i}><span className="mr-2 font-mono text-xs text-mute">{formatInterviewTime(turn.at_ms)}</span><strong>{turn.speaker === "interviewer" ? "Maya" : "You"}:</strong> {turn.text}</li>)}</ol>
        </section>}
      </>}
    </main>
  );
}
