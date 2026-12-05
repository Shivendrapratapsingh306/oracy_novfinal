"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/Button";
import { Badge, Card, PageHeader, SelectField } from "@/components/dashboard/ui";
import { QUESTION_BANK, SUBJECTS, generateQuiz, topicsOf, type QuizQuestion, type Subject } from "./questionBank";
import { QuizRoom } from "./QuizRoom";
import { AdaptiveQuiz, levelName, relevanceFrom } from "./adaptive";
import { loadMastery, loadResumeProfile, type MasteryMap, type ResumeProfile } from "@/lib/skillProfile";
import { createQuizRoom } from "@/services/api";
import { useSession } from "@/hooks/useSession";

const countOptions = [5, 10, 15, 20].map((n) => ({ value: String(n), label: `${n} questions` }));
const subjectOptions = [{ value: "all", label: "All subjects" }, ...SUBJECTS.map((s) => ({ value: s, label: s }))];

export function QuestionnairePage() {
  const router = useRouter();
  const session = useSession();
  const [mode, setMode] = useState<"proctor" | "participate">("proctor");
  const [groupCount, setGroupCount] = useState("10");
  const [roomError, setRoomError] = useState("");
  const [creating, setCreating] = useState(false);

  async function openRoom() {
    setCreating(true); setRoomError("");
    try {
      const room = await createQuizRoom({ mode, count: Number(groupCount), name: session?.name || "Host" });
      sessionStorage.setItem(`oracy.quizhost.${room.code}`, room.host_token);
      router.push(`/quiz/${room.code}`);
    } catch (reason) {
      setRoomError(reason instanceof Error ? reason.message : "Could not create the room.");
      setCreating(false);
    }
  }
  const [quiz, setQuiz] = useState<QuizQuestion[] | null>(null);
  const [engine, setEngine] = useState<AdaptiveQuiz | null>(null);
  const [kind, setKind] = useState<"adaptive" | "random">("adaptive");
  const [resume, setResume] = useState<ResumeProfile | null>(null);
  const [mastery, setMastery] = useState<MasteryMap>({});
  useEffect(() => { setResume(loadResumeProfile()); setMastery(loadMastery()); }, [quiz]);
  const relevance = useMemo(() => relevanceFrom(resume), [resume]);
  const resumeSubjects = SUBJECTS.filter((s) => relevance[s] >= 1);
  const [count, setCount] = useState("10");
  const [pick, setPick] = useState("all");
  const [subject, setSubject] = useState<Subject>(SUBJECTS[0]);

  const topics = useMemo(() => topicsOf(subject), [subject]);

  function start() {
    const only = pick === "all" ? undefined : (pick as Subject);
    if (kind === "adaptive") {
      setEngine(new AdaptiveQuiz({ count: Number(count), subject: only, resume, mastery: loadMastery() }));
      setQuiz([]);
    } else {
      setEngine(null);
      setQuiz(generateQuiz(Number(count), only));
    }
  }

  if (quiz) return <QuizRoom quiz={quiz} adaptive={engine ?? undefined} onExit={() => { setQuiz(null); setEngine(null); }} />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={<Badge tone="neutral">{QUESTION_BANK.length} questions</Badge>}
        title="Questionnaire"
        description={`${SUBJECTS.length} subjects: ${SUBJECTS.join(", ")}. Browse by topic, or take a proctored quiz that adapts to you.`}
      />

      <Card className="p-5">
        <h2 className="font-display text-2xl">Proctored quiz</h2>
        <p className="mt-1 text-sm text-ink/70">Camera on, full screen, no tab switching. Three warnings end the quiz.</p>
        <div className="mt-3 rounded-xl border border-line p-3 text-sm text-ink/80">
          {resume
            ? <>Personalised for your resume ({resume.role}): {resumeSubjects.length ? <strong>{resumeSubjects.join(", ")}</strong> : "no subject keywords found"} will be asked more often.</>
            : <>Upload your resume in <strong>Interview setup</strong> to personalise the quiz to your skills. Until then it adapts to your answers only.</>}
          {Object.keys(mastery).length > 0 && (
            <p className="mt-2 text-xs text-mute">
              Your saved levels: {Object.entries(mastery).map(([s, m]) => `${s} ${levelName(m.theta)}`).join(" · ")}
            </p>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <SelectField label="Quiz type" options={[{ value: "adaptive", label: "Personalised (adaptive)" }, { value: "random", label: "Random" }]} value={kind} onChange={(e) => setKind(e.target.value as "adaptive" | "random")} />
          <SelectField label="Subject" options={subjectOptions} value={pick} onChange={(e) => setPick(e.target.value)} />
          <SelectField label="Length" options={countOptions} value={count} onChange={(e) => setCount(e.target.value)} />
          <Button onClick={start}>Start quiz</Button>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="font-display text-2xl">Group quiz with a link</h2>
        <p className="mt-1 text-sm text-ink/70">Create a room, share the link with up to 5 people. Everyone joins with camera and microphone on. A look away, tab switch or phone is a warning; 3 warnings end that person&apos;s quiz.</p>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <SelectField label="Your role" options={[{ value: "proctor", label: "I proctor (watch everyone)" }, { value: "participate", label: "I take the quiz too" }]} value={mode} onChange={(e) => setMode(e.target.value as "proctor" | "participate")} />
          <SelectField label="Length" options={countOptions} value={groupCount} onChange={(e) => setGroupCount(e.target.value)} />
          <Button disabled={creating} onClick={() => void openRoom()}>{creating ? "Creating…" : "Create room link"}</Button>
        </div>
        {roomError && <p className="mt-3 text-sm text-bad">{roomError}</p>}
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
