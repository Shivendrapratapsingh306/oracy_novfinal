import { PdfDocument } from "@/lib/pdf";
import type { SavedAnswer } from "@/services/admin";
import { integrity, RULE_LABEL } from "./proctoring/integrity";
import type { ProctorCode } from "@/features/questionnaire/useProctor";
import type { InterviewReport } from "./interviewProtocol";
import { formatInterviewTime } from "./InterviewReportPanel";

export interface ReportPdfInput {
  candidate: { name: string; email: string };
  role: string;
  date: Date;
  report?: InterviewReport | null;
  answers: SavedAnswer[];
  proctoring?: { events: { at_ms: number; code: string; reason: string }[]; terminated: boolean } | null;
}

const pct = (v: number | null | undefined) => (v == null ? "-" : `${v}%`);
const val = (v: number | string | null | undefined, unit = "") => (v == null ? "-" : `${v}${unit}`);

/** Builds the interview result as a PDF file and downloads it. */
export function downloadReportPdf(input: ReportPdfInput) {
  const stats = input.report?.stats;
  const pdf = new PdfDocument(`Oracy interview report - ${input.candidate.name} - ${input.date.toLocaleDateString()} - practice score, not a hiring prediction`);

  pdf.paragraph("ORACY", 11, { bold: true, color: [0.43, 0.3, 0.22], gap: 0 });
  pdf.paragraph("Interview result", 24, { bold: true, gap: 8 });
  pdf.row("Candidate", input.candidate.name);
  pdf.row("Email", input.candidate.email);
  pdf.row("Role", input.role);
  pdf.row("Date", input.date.toLocaleString());
  if (stats) pdf.row("Length", `${formatInterviewTime(stats.duration_ms)} min, ${stats.answered} answered`);
  pdf.space(8);
  pdf.line();

  // ---- headline scores ----
  const marks = input.answers.map((a) => a.score);
  const answerAvg = marks.length ? Math.round((marks.reduce((s, v) => s + v, 0) / marks.length) * 10) / 10 : null;
  pdf.heading("Scores");
  pdf.bar("Overall practice score (speech + presence)", stats?.overall ?? null);
  pdf.bar("Answer quality (NLP model, average out of 10)", answerAvg, 10);
  pdf.bar("Speech", stats?.speech.score ?? null);
  pdf.bar("Body language", stats?.body?.score ?? null);
  pdf.bar("Camera presence", stats?.camera.score ?? null);
  if (input.proctoring) {
    const summary = integrity(input.proctoring.events.map((e) => ({ code: e.code as ProctorCode })), input.proctoring.terminated);
    pdf.bar(`Integrity (${summary.band})`, summary.score);
  }

  // ---- answers ----
  if (input.answers.length) {
    pdf.heading("Answers");
    input.answers.forEach((a, i) => {
      pdf.ensure(60);
      pdf.paragraph(`${i + 1}. ${a.q}`, 10.5, { bold: true, gap: 1 });
      pdf.paragraph(`${a.score}/10 - ${a.verdict} - ${a.kind}${a.topic ? `, ${a.topic}` : ""}`, 9.5, { color: [0.35, 0.4, 0.5], indent: 12, gap: 1 });
      if (a.correct) pdf.paragraph(`Correct: ${a.correct}`, 9.5, { indent: 12, gap: 1 });
      if (a.missing) pdf.paragraph(`Missing: ${a.missing}`, 9.5, { indent: 12, gap: 6 });
    });
  }

  // ---- delivery ----
  if (stats) {
    pdf.heading("Speech and voice");
    pdf.row("Pace", val(stats.speech.wpm, " words per minute"));
    pdf.row("Filler words", `${stats.speech.fillers} (${val(stats.speech.fillers_per_100_words)} per 100 words)`);
    pdf.row("Long pauses", String(stats.speech.pauses));
    pdf.row("Possible grammar issues", String(stats.speech.grammar_count));
    if (stats.voice) {
      pdf.row("Typical pitch", val(stats.voice.pitch_median_hz, " Hz"));
      pdf.row("Pitch variety", val(stats.voice.pitch_range_st, " semitones"));
      pdf.row("Loudness", val(stats.voice.volume_dbfs, " dBFS"));
      pdf.row("Verbal crutches", String(stats.voice.crutches));
    }
    if (stats.body) {
      pdf.heading("Body language");
      pdf.row("Eye contact", pct(stats.body.eye_contact.percent));
      pdf.row("Upright posture", pct(stats.body.posture.upright_percent));
      pdf.row("Fidgeting", `${stats.body.motion.fidget_seconds} s`);
      pdf.row("Smiling", pct(stats.body.expression.smile_percent));
    }
  }

  // ---- coaching ----
  if (input.report) {
    pdf.heading("Coaching");
    if (input.report.summary) pdf.paragraph(input.report.summary, 10);
    input.report.moments.forEach((m) => {
      pdf.paragraph(`${formatInterviewTime(m.start_ms)}  ${m.observation}`, 9.5, { indent: 8, gap: 0 });
      pdf.paragraph(`Next time: ${m.next_step}`, 9.5, { indent: 20, color: [0.35, 0.4, 0.5] });
    });
    if (stats?.drills.length) {
      pdf.paragraph("Practice drills", 10, { bold: true, gap: 1 });
      stats.drills.forEach((d) => pdf.paragraph(`- ${d}`, 9.5, { indent: 8, gap: 1 }));
    }
  }

  // ---- proctoring ----
  if (input.proctoring) {
    pdf.heading("Proctoring");
    if (input.proctoring.terminated) pdf.paragraph("The interview was ended automatically after reaching the warning limit.", 10, { color: [0.7, 0.15, 0.15] });
    if (!input.proctoring.events.length) pdf.paragraph("No rule was broken.", 10);
    input.proctoring.events.forEach((e) => pdf.paragraph(`${formatInterviewTime(e.at_ms)}  ${RULE_LABEL[e.code as ProctorCode] ?? e.code}: ${e.reason}`, 9.5, { indent: 8, gap: 1 }));
  }

  const safe = (text: string) => text.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40) || "report";
  pdf.download(`Oracy-${safe(input.candidate.name)}-${safe(input.role)}-${input.date.toISOString().slice(0, 10)}.pdf`);
}
