import { getQuestionsForRole } from "./interviewQuestions";
import { TECH_BANK, TECH_TOPICS, pickTechnical, type Level, type TechTopic } from "./technicalBank";
import type { ResumeContext, RoleQuestion } from "@/services/api";
import { subjectsFor } from "../questionnaire/adaptive";
import type { Subject } from "../questionnaire/questionBank";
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

/* ---------------- Role -> technical topics ----------------
 * When a role is picked, ONLY that role's topics are asked (a Frontend Developer is never asked OS or DBMS).
 * Known roles use this table; any other role is matched by keywords; with no match, all topics are used. */
export const ROLE_TOPICS: Record<string, TechTopic[]> = {
  "data analyst": ["DBMS & SQL", "Python", "Machine Learning"],
  "python developer": ["Python", "DBMS & SQL", "Web Development"],
  "software developer": ["Java & DSA", "DBMS & SQL", "Operating Systems", "Computer Networks"],
  "software engineer": ["Java & DSA", "DBMS & SQL", "Operating Systems", "Computer Networks"],
  "machine learning engineer": ["Machine Learning", "Python"],
  "frontend developer": ["Web Development"],
  "frontend engineer": ["Web Development"],
  "java developer": ["Java & DSA", "DBMS & SQL"],
  "backend developer": ["DBMS & SQL", "Web Development", "Computer Networks", "Operating Systems"],
  "backend engineer": ["DBMS & SQL", "Web Development", "Computer Networks", "Operating Systems"],
  "full stack developer": ["Web Development", "DBMS & SQL"],
  "data scientist": ["Machine Learning", "Python", "DBMS & SQL"],
  "devops engineer": ["Cloud & DevOps", "Operating Systems", "Computer Networks"],
};

export function roleTopics(role: string): TechTopic[] {
  const key = role.trim().toLowerCase();
  if (ROLE_TOPICS[key]) return ROLE_TOPICS[key];
  const fromWords = Array.from(new Set(subjectsFor([role]).map((s) => SUBJECT_TO_TOPIC[s]).filter((t): t is TechTopic => Boolean(t))));
  return fromWords.length ? fromWords : TECH_TOPICS.slice();
}

/** A resume skill question is kept only when its skill belongs to the role's topics. */
function fitsRole(item: RoleQuestion, topics: TechTopic[]): boolean {
  const mapped = subjectsFor([item.topic, item.q]).map((s) => SUBJECT_TO_TOPIC[s]).filter(Boolean) as TechTopic[];
  return mapped.some((t) => topics.includes(t));
}

function technical(count: number, extra: RoleQuestion[] = [], role = ""): Ask[] {
  const topics = roleTopics(role);
  const own: Ask[] = shuffle(extra.filter((item) => item.q && item.ideal && fitsRole(item, topics))).slice(0, count)
    .map((item) => ({ q: item.q, kind: "technical" as const, topic: item.topic || "Role skills", level: "medium", hint: "Be specific: explain the idea, then an example from your own work.", ideal: item.ideal }));
  if (own.length >= count) return own;
  const seen = new Set(own.map((item) => item.q));
  const filler = pickTechnical(count + own.length, topics).filter((item) => !seen.has(item.q)).slice(0, count - own.length);
  return own.concat(filler.map((item) => ({ q: item.q, kind: "technical" as const, topic: item.topic, level: item.level, hint: item.hint, ideal: item.ideal })));
}

/** 10 shuffled questions by default. Mixed alternates technical and behavioural so neither comes twice in a row. */
export function buildAsks(type: InterviewType, role: string, count = 10, extra: RoleQuestion[] = []): Ask[] {
  if (type === "technical") return technical(count, extra, role);
  if (type === "behavioural") return behavioural(role, count);
  const tech = technical(Math.ceil(count / 2), extra, role);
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

/* ------------------------------------------------------------------------------------------------
 * Personalised interview planner (used by the offline interviewer, i.e. no AI key needed).
 * Works like a real interviewer:
 *  1. Opens with "tell me about yourself", greets the candidate by name.
 *  2. Asks about a project from the resume, and about skills the resume mentions ("Your resume mentions React...").
 *  3. Picks technical topics by resume skills + target role (weighted random), not uniformly.
 *  4. Adapts to the last answer's NLP score (0-100):
 *       score >= 75  -> go deeper: harder question on the same topic
 *       score < 45   -> step back: easier question on the same topic
 *       otherwise    -> move to another topic at the current level
 *  5. Closes with a "why this role" question.
 * ---------------------------------------------------------------------------------------------- */

export interface PlannedAsk extends Ask { say: string }
export interface PlannerOptions {
  type: InterviewType; role: string; resume?: ResumeContext; name?: string; count?: number; random?: () => number;
}

const LEVELS = ["easy", "medium", "hard"] as const;
const SUBJECT_TO_TOPIC: Partial<Record<Subject, TechTopic>> = {
  DSA: "Java & DSA", Java: "Java & DSA", OOPs: "Java & DSA", "Computer Networks": "Computer Networks",
  "Operating Systems": "Operating Systems", DBMS: "DBMS & SQL", Python: "Python", "Web Development": "Web Development",
  "Machine Learning": "Machine Learning", "Cloud & DevOps": "Cloud & DevOps",
};
const MOVE_ON = ["Thank you.", "Okay, got it.", "Alright, thanks.", "Understood.", "Thanks, that helps."];

/** Topic weights: resume skill 3, role keyword 2, missing skill 1.5, everything else 0.5. */
export function topicWeights(role: string, resume?: ResumeContext): Record<TechTopic, number> {
  const weights = Object.fromEntries(TECH_TOPICS.map((t) => [t, 0.5])) as Record<TechTopic, number>;
  const bump = (words: string[], value: number) => {
    for (const s of subjectsFor(words)) { const t = SUBJECT_TO_TOPIC[s]; if (t) weights[t] = Math.max(weights[t], value); }
  };
  bump(resume?.missing_skills ?? [], 1.5);
  bump([role], 2);
  bump(resume?.skills ?? [], 3);
  return weights;
}

/** A short project name from a resume line like "Oracy – AI interview coach built with Next.js". */
export function projectTitle(line: string): string {
  const head = line.replace(/^[\s•\-*\d.]+/, "").split(/\s[–—|:-]\s|[.;(]/)[0].trim();
  return (head.length > 70 ? `${head.slice(0, 67).trim()}…` : head) || "one of your projects";
}

export class InterviewPlanner {
  readonly total: number;
  readonly asked: PlannedAsk[] = [];
  private slots: ("intro" | "project" | "technical" | "behavioural" | "closing")[];
  private random: () => number;
  private weights: Record<TechTopic, number>;
  private topics: TechTopic[];
  private level: number = 1; // index into LEVELS, starts at medium
  private sameTopicRun = 0;
  /** The last technical question and its score; in a mixed interview a behavioural question sits in between. */
  private lastTech: { ask: PlannedAsk; score: number } | null = null;
  private skillQuestions: RoleQuestion[];
  private softPool: Ask[];
  private options: PlannerOptions;

  constructor(options: PlannerOptions) {
    this.options = options;
    this.random = options.random ?? Math.random;
    this.total = options.count ?? 10;
    this.weights = topicWeights(options.role, options.resume);
    this.topics = roleTopics(options.role);
    this.skillQuestions = (options.resume?.questions ?? []).filter((item) => item.q && item.ideal && fitsRole(item, this.topics)).slice(0, 3);
    // "Why this role?" is kept for the closing question, so it is not asked twice.
    // A resume project question replaces the generic "project you are proud of" one.
    const project = (options.resume?.projects?.length ?? 0) > 0;
    this.softPool = behavioural(options.role, this.total + 6)
      .filter((item) => !/\bwhy (are|do) you\b|interested in this/i.test(item.q) && !(project && /\bproject\b/i.test(item.q)));
    const n = this.total;
    const slots: InterviewPlanner["slots"] = ["intro"];
    if (options.type === "technical") {
      if (project) slots.push("project");
      while (slots.length < n) slots.push("technical");
    } else if (options.type === "behavioural") {
      if (project) slots.push("project");
      while (slots.length < n - 1) slots.push("behavioural");
      slots.push("closing");
    } else {
      // mixed: technical and behavioural alternate after the intro; the project question takes a behavioural turn.
      let tech = true;
      let projectDone = !project;
      while (slots.length < n - 1) {
        if (tech) slots.push("technical");
        else { slots.push(projectDone ? "behavioural" : "project"); projectDone = true; }
        tech = !tech;
      }
      slots.push("closing");
    }
    this.slots = slots.slice(0, n);
  }

  get done() { return this.asked.length >= this.slots.length; }

  /** First question (the greeting is added by the interviewer voice). */
  first(): PlannedAsk {
    const q = "To start, tell me a little about yourself: your background, the skills you are strongest in, and what brings you to this role.";
    return this.push({ q, say: q, kind: "behavioural", topic: "Introduction", hint: "About a minute: education, two or three key skills, one project, and why this role." });
  }

  /** Next question, adapted to the score (0-100) of the answer just given; null when the interview is over. */
  next(lastScore?: number): PlannedAsk | null {
    if (!this.asked.length) return this.first();
    if (this.done) return null;
    const slot = this.slots[this.asked.length];
    const last = this.asked[this.asked.length - 1];
    if (last.kind === "technical") this.lastTech = { ask: last, score: lastScore ?? 0 };
    if (slot === "project") return this.project();
    if (slot === "closing") return this.closing();
    if (slot === "behavioural") return this.soft(last, lastScore);
    return this.technical(last.kind === "technical");
  }

  private push(ask: PlannedAsk): PlannedAsk { this.asked.push(ask); return ask; }
  private used(q: string) { return this.asked.some((a) => a.q === q); }
  private lastAck = -1;
  /** A short acknowledgement, never the same one twice in a row. */
  private ack() {
    let i = Math.floor(this.random() * MOVE_ON.length);
    if (i === this.lastAck) i = (i + 1) % MOVE_ON.length;
    this.lastAck = i;
    return MOVE_ON[i];
  }

  private project(): PlannedAsk {
    const line = this.options.resume?.projects?.[0] ?? "";
    const title = projectTitle(line);
    const q = `Walk me through ${title}: what problem did it solve, what was your role, and what was the hardest technical challenge?`;
    return this.push({
      q, say: `${this.ack()} I was looking at your resume. ${q}`, kind: "behavioural", topic: "Your project",
      hint: "Situation → your part → what you built (tech choices) → result with a number → what you would improve.",
    });
  }

  private closing(): PlannedAsk {
    const role = (this.options.role || "").trim();
    const q = `Last question: why do you want this ${role ? (/\brole$/i.test(role) ? role : `${role} role`) : "role"}, and what would you like to learn in your first year?`;
    return this.push({ q, say: `${this.ack()} We're almost done. ${q}`, kind: "behavioural", topic: "Closing", hint: "Connect your skills and projects to the role; end with a specific learning goal." });
  }

  private soft(last: PlannedAsk, lastScore?: number): PlannedAsk {
    const next = this.softPool.find((item) => !this.used(item.q)) ?? BEHAVIOURAL.map((q) => ({ q, kind: "behavioural" as const, topic: "Behavioural", hint: STAR_HINT })).find((item) => !this.used(item.q));
    const q = next?.q ?? "Tell me about a time you had to learn something new quickly.";
    const lead = last.kind === "behavioural" && lastScore !== undefined && lastScore < 45
      ? "Thanks. For this one, try to use one specific example from your own experience."
      : this.ack();
    return this.push({ ...(next ?? { kind: "behavioural", topic: "Behavioural", hint: STAR_HINT }), q, say: `${lead} ${q}` });
  }

  private technical(followsTechnical: boolean): PlannedAsk {
    // 1. A question written from the candidate's own resume skills (from the resume NLP step).
    const own = this.skillQuestions.find((item) => !this.used(item.q));
    const techSoFar = this.asked.filter((a) => a.kind === "technical").length;
    if (own && techSoFar % 2 === 0 && techSoFar < 5) {
      return this.push({
        q: own.q, say: `${this.ack()} Your resume mentions ${own.topic || "this skill"}. ${own.q}`, kind: "technical",
        topic: own.topic || "Role skills", level: "medium", hint: "Explain the idea, then an example from your own work.", ideal: own.ideal,
      });
    }

    // 2. Adapt difficulty and topic to the previous technical answer.
    const prev = this.lastTech?.ask;
    const lastTopic = prev && TECH_TOPICS.includes(prev.topic as TechTopic) ? (prev.topic as TechTopic) : null;
    let topic: TechTopic;
    let lead = this.ack();
    const score = this.lastTech?.score;
    const back = followsTechnical ? "" : "Back to the technical side. ";
    if (lastTopic && score !== undefined && score < 45 && this.level > 0 && this.sameTopicRun < 1) {
      this.level -= 1; topic = lastTopic; this.sameTopicRun += 1;
      lead = `${followsTechnical ? "That's okay. " : this.ack() + " " + back}Let's take a simpler one on ${topic}.`;
    } else if (lastTopic && score !== undefined && score >= 75 && this.level < 2 && this.sameTopicRun < 1) {
      this.level += 1; topic = lastTopic; this.sameTopicRun += 1;
      lead = `${followsTechnical ? "Good answer. " : this.ack() + " " + back + "You did well on " + topic + " earlier, so "}let's go a bit deeper on ${topic}.`.replace(/\. let/, ". Let");
    } else {
      if (score !== undefined && score >= 75 && this.level < 2) this.level += 1;
      if (score !== undefined && score < 45 && this.level > 0) this.level -= 1;
      topic = this.pickTopic(lastTopic);
      this.sameTopicRun = 0;
      if (lastTopic && topic !== lastTopic) lead = `${this.ack()} ${followsTechnical ? "Let's switch to" : "Now a technical one on"} ${topic}.`;
      else if (!lastTopic && techSoFar === 0) lead = `${this.ack()} Let's move to some technical questions, starting with ${topic}.`;
    }
    const item = this.bankQuestion(topic, LEVELS[this.level]);
    return this.push({ q: item.q, say: `${lead} ${item.q}`, kind: "technical", topic: item.topic, level: item.level, hint: item.hint, ideal: item.ideal });
  }

  /** Weighted random topic, only from the role's topics; not the same as the last one unless the role has just one. */
  private pickTopic(avoid: TechTopic | null): TechTopic {
    const left = this.topics.filter((t) => TECH_BANK.some((q) => q.topic === t && !this.used(q.q)));
    const others = left.filter((t) => t !== avoid);
    const open = others.length ? others : left.length ? left : this.topics;
    const asked = (t: TechTopic) => this.asked.filter((a) => a.topic === t).length;
    const weights = open.map((t) => this.weights[t] / (1 + asked(t)));
    let r = this.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < open.length; i++) { r -= weights[i]; if (r <= 0) return open[i]; }
    return open[open.length - 1] ?? this.topics[0];
  }

  private bankQuestion(topic: TechTopic, level: Level) {
    const pool = TECH_BANK.filter((q) => q.topic === topic && !this.used(q.q));
    const exact = pool.filter((q) => q.level === level);
    const near = exact.length ? exact : pool.filter((q) => Math.abs(LEVELS.indexOf(q.level) - LEVELS.indexOf(level)) === 1);
    const choices = near.length ? near : pool.length ? pool
      : TECH_BANK.filter((q) => this.topics.includes(q.topic) && !this.used(q.q)).concat(TECH_BANK.filter((q) => this.topics.includes(q.topic)));
    return choices[Math.floor(this.random() * choices.length)];
  }
}
