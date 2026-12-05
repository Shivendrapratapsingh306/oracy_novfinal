import { getQuestionsForRole } from "./interviewQuestions";
import { pickTechnical } from "./technicalBank";
import type { RoleQuestion } from "@/services/api";
import { BEHAVIOURAL, STAR_HINT } from "./behaviouralBank";

export type InterviewType = "technical" | "behavioural" | "mixed";

/** One question Maya will ask. `hint` and `ideal` are shown on request. */
export interface Ask { q: string; kind: "technical" | "behavioural"; topic: string; level?: string; hint?: string; ideal?: string }

function shuffle<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function behavioural(role: string, count: number): Ask[] {
  const fromRole = getQuestionsForRole(role).map((item) => ({ q: item.question, tip: item.tip }));
  const pool = shuffle([...fromRole, ...BEHAVIOURAL.map((q) => ({ q, tip: STAR_HINT }))]);
  const seen = new Set<string>();
  return pool.filter((item) => !seen.has(item.q) && seen.add(item.q)).slice(0, count)
    .map((item) => ({ q: item.q, kind: "behavioural" as const, topic: "Behavioural", hint: item.tip }));
}

function technical(count: number, extra: RoleQuestion[] = []): Ask[] {
  const own: Ask[] = shuffle(extra.filter((item) => item.q && item.ideal)).slice(0, count)
    .map((item) => ({ q: item.q, kind: "technical" as const, topic: item.topic || "Role skills", level: "medium", hint: "Be specific: explain the idea, then an example from your own work.", ideal: item.ideal }));
  if (own.length >= count) return own;
  const seen = new Set(own.map((item) => item.q));
  const filler = pickTechnical(count + own.length).filter((item) => !seen.has(item.q)).slice(0, count - own.length);
  return own.concat(filler.map((item) => ({ q: item.q, kind: "technical" as const, topic: item.topic, level: item.level, hint: item.hint, ideal: item.ideal })));
}

/** 10 shuffled questions by default. Mixed alternates technical and behavioural so neither comes twice in a row. */
export function buildAsks(type: InterviewType, role: string, count = 10, extra: RoleQuestion[] = []): Ask[] {
  if (type === "technical") return technical(count, extra);
  if (type === "behavioural") return behavioural(role, count);
  const tech = technical(Math.ceil(count / 2), extra);
  const soft = behavioural(role, Math.floor(count / 2));
  const order = Math.random() < 0.5;
  const result: Ask[] = [];
  for (let i = 0; i < count; i++) {
    const pick = (i % 2 === 0) === order ? tech : soft;
    const next = pick.shift() ?? tech.shift() ?? soft.shift();
    if (next) result.push(next);
  }
  return result;
}
