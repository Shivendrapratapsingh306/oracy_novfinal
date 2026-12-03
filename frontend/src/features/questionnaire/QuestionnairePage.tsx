"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/Button";
import { Badge, Card, PageHeader, SelectField } from "@/components/dashboard/ui";
import { QUESTION_BANK, SUBJECTS, generateQuiz, topicsOf, type QuizQuestion, type Subject } from "./questionBank";
import { QuizRoom } from "./QuizRoom";

const countOptions = [5, 10, 15, 20].map((n) => ({ value: String(n), label: `${n} questions` }));
const subjectOptions = [{ value: "all", label: "All subjects" }, ...SUBJECTS.map((s) => ({ value: s, label: s }))];

export function QuestionnairePage() {
  const [quiz, setQuiz] = useState<QuizQuestion[] | null>(null);
  const [count, setCount] = useState("10");
  const [pick, setPick] = useState("all");
  const [subject, setSubject] = useState<Subject>(SUBJECTS[0]);

  const topics = useMemo(() => topicsOf(subject), [subject]);

  if (quiz) return <QuizRoom quiz={quiz} onExit={() => setQuiz(null)} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={<Badge tone="neutral">{QUESTION_BANK.length} questions</Badge>}
        title="Questionnaire"
        description="B.Tech CSE core questions on DSA, Java, OOPs, Computer Networks, Operating Systems and DBMS. Browse by topic, or generate a proctored random quiz."
      />

      <Card className="p-5">
        <h2 className="font-display text-2xl">Random proctored quiz</h2>
        <p className="mt-1 text-sm text-ink/70">Camera on, full screen, no tab switching. Three warnings end the quiz.</p>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <SelectField label="Subject" options={subjectOptions} value={pick} onChange={(e) => setPick(e.target.value)} />
          <SelectField label="Length" options={countOptions} value={count} onChange={(e) => setCount(e.target.value)} />
          <Button onClick={() => setQuiz(generateQuiz(Number(count), pick === "all" ? undefined : (pick as Subject)))}>Generate quiz</Button>
        </div>
      </Card>

      <section aria-label="Question bank">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Subjects">
          {SUBJECTS.map((s) => (
            <button
              key={s} type="button" role="tab" aria-selected={subject === s} onClick={() => setSubject(s)}
              className={`rounded-full border px-4 py-2 text-sm transition ${subject === s ? "border-cobalt bg-cobalt text-onaccent" : "border-line bg-card hover:border-cobalt"}`}
            >
              {s} <span className="opacity-70">({QUESTION_BANK.filter((q) => q.subject === s).length})</span>
            </button>
          ))}
        </div>

        <div className="mt-5 space-y-4">
          {topics.map((topic) => {
            const items = QUESTION_BANK.filter((q) => q.subject === subject && q.topic === topic);
            return (
              <Card key={topic} className="p-5">
                <h3 className="font-display text-xl">{topic} <span className="text-sm text-mute">({items.length})</span></h3>
                <ol className="mt-3 space-y-3">
                  {items.map((item) => (
                    <li key={item.id} className="rounded-xl border border-line p-3">
                      <details>
                        <summary className="cursor-pointer text-sm font-medium">{item.q}</summary>
                        <ul className="mt-2 space-y-1 text-sm">
                          {item.options.map((option, i) => (
                            <li key={option} className={i === item.answer ? "font-medium text-ok" : "text-ink/75"}>
                              {String.fromCharCode(65 + i)}. {option}{i === item.answer ? "  ✓" : ""}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  ))}
                </ol>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
