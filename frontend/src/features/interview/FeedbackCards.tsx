import type { AnswerEvaluation } from "@/services/api";
import type { Ask } from "./interviewPlan";

export interface FeedbackItem { id: number; ask: Ask; status: "loading" | "done" | "off"; result?: AnswerEvaluation }

const verdictTone: Record<string, string> = { Strong: "text-ok", Good: "text-ok", "Needs improvement": "text-amber-800", Weak: "text-red-700" };

/** Instant feedback shown right after each answer. Newest first. */
export function FeedbackCards({ items }: { items: FeedbackItem[] }) {
  if (!items.length) return null;
  const aiOff = items.every((item) => item.status === "off");
  return (
    <section aria-labelledby="feedback-title" className="mt-6">
      <h2 id="feedback-title" className="font-display text-2xl">Instant feedback</h2>
      {aiOff && <p className="mt-2 rounded-xl border border-line bg-card p-4 text-sm text-ink/75">AI feedback is switched off on this server, so answers are not scored. Pace, posture and the other signals still work. {items[0].result?.reason}</p>}
      <ol className="mt-4 space-y-4">
        {items.filter((item) => item.status !== "off").map(({ id, ask, status, result }) => (
          <li key={id} className="rounded-2xl border border-line bg-card p-5 text-sm">
            <p className="text-xs uppercase tracking-wide text-mute">{ask.topic}{ask.level ? ` · ${ask.level}` : ""}</p>
            <h3 className="mt-1 font-medium text-ink">{ask.q}</h3>
            {status === "loading" && <p className="mt-3 text-mute" role="status">Evaluating your answer…</p>}
            {status === "done" && result && (
              <div className="mt-3 space-y-2 leading-relaxed">
                <p><strong className="font-display text-2xl">{result.score}/10</strong> <span className={`ml-2 font-medium ${verdictTone[result.verdict ?? ""] ?? ""}`}>{result.verdict}</span></p>
                <p><strong>What was correct: </strong>{result.correct}</p>
                <p><strong>Missing or incorrect: </strong>{result.missing}</p>
                <p className="rounded-xl bg-cobalt/10 p-3"><strong>Better answer: </strong>{result.better_answer}</p>
                <p><strong>Follow-up to prepare for: </strong>{result.follow_up}</p>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
