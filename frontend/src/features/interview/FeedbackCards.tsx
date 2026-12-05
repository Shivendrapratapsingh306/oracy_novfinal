import type { AnswerEvaluation } from "@/services/api";
import { ProgressBar } from "@/components/dashboard/ui";
import type { Ask } from "./interviewPlan";

export interface FeedbackItem { id: number; ask: Ask; status: "loading" | "done" | "off"; result?: AnswerEvaluation }

const verdictTone: Record<string, string> = { Strong: "text-ok", Good: "text-ok", "Needs improvement": "text-amber-800", Weak: "text-red-700" };

const criteriaLabels: [string, string][] = [["accuracy", "Accuracy"], ["depth", "Depth"], ["structure", "Structure"], ["communication", "Clarity"], ["relevance", "Relevance"]];

function List({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <p className="font-semibold">{title}</p>
      <ul className="ml-4 list-disc">{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
}

/** Instant feedback shown right after each answer. Newest first. */
export function FeedbackCards({ items }: { items: FeedbackItem[] }) {
  if (!items.length) return null;
  const aiOff = items.every((item) => item.status === "off");
  return (
    <section aria-labelledby="feedback-title" className="mt-6">
      <h2 id="feedback-title" className="font-display text-2xl">Instant feedback</h2>
      <p className="mt-1 text-xs uppercase tracking-wide text-mute">Marked by the NLP model: TF-IDF similarity, key-term coverage and a trained regression</p>
      {aiOff && <p className="mt-2 rounded-xl border border-line bg-card p-4 text-sm text-ink/75">Answers could not be scored right now. Pace, posture and the other signals still work. {items[0].result?.reason}</p>}
      <ol className="mt-4 space-y-4">
        {items.filter((item) => item.status !== "off").map(({ id, ask, status, result }) => (
          <li key={id} className="rounded-2xl border border-line bg-card p-5 text-sm">
            <p className="text-xs uppercase tracking-wide text-mute">{ask.topic}{ask.level ? ` · ${ask.level}` : ""}</p>
            <h3 className="mt-1 font-medium text-ink">{ask.q}</h3>
            {status === "loading" && <p className="mt-3 text-mute" role="status">Evaluating your answer…</p>}
            {status === "done" && result && (
              <div className="mt-3 space-y-2 leading-relaxed">
                <p><strong className="font-display text-2xl">{result.score}/10</strong> <span className={`ml-2 font-medium ${verdictTone[result.verdict ?? ""] ?? ""}`}>{result.verdict}</span></p>
                {result.criteria && (
                  <ul className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-5" aria-label="Score breakdown">
                    {criteriaLabels.map(([key, label]) => (
                      <li key={key}>
                        <div className="flex justify-between text-xs text-mute"><span>{label}</span><span>{result.criteria?.[key as keyof typeof result.criteria]}/10</span></div>
                        <ProgressBar value={(result.criteria?.[key as keyof typeof result.criteria] ?? 0) * 10} label={`${label} score`} />
                      </li>
                    ))}
                  </ul>
                )}
                <p><strong>What was correct: </strong>{result.correct}</p>
                <p><strong>Missing or incorrect: </strong>{result.missing}</p>
                <List title="Your strengths" items={result.strengths} />
                <List title="Work on" items={result.improvements} />
                <List title="A strong answer covers" items={result.key_points} />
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
