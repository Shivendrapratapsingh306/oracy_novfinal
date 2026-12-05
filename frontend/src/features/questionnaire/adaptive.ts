/**
 * Adaptive (personalised) quiz — no API, no LLM. Two ideas:
 *
 * 1. Item Response Theory (1-parameter Rasch model) + Elo update, the method used by GRE/GMAT-style adaptive tests.
 *    Each subject has an ability score theta. Each question has a difficulty b (easy -1, medium 0, hard +1).
 *    Chance of a correct answer:   P = 1 / (1 + e^-(theta - b))
 *    After an answer (y = 1 right, 0 wrong):   theta = theta + K * (y - P)
 *    Next question = the one whose difficulty is closest to theta (that question tells us the most about the candidate).
 *    Right answer -> theta goes up -> harder question. Wrong answer -> theta goes down -> easier question.
 *
 * 2. Resume personalisation: skills from the resume (and the target role) are mapped to subjects with a keyword
 *    lexicon. Subjects from the resume are asked more often, and weak subjects (low theta) are revisited.
 *
 * Ability is saved per subject in this browser, so the next quiz starts at the candidate's level.
 */
import { QUESTION_BANK, SUBJECTS, shuffleOptions, type Level, type QuizQuestion, type Subject } from "./questionBank";
import type { MasteryMap, ResumeProfile } from "@/lib/skillProfile";

export const DIFFICULTY: Record<Level, number> = { easy: -1, medium: 0, hard: 1 };
export const K = 0.6;
const START_KNOWN = 0.4;   // a subject the resume claims: start at medium-hard
const START_UNKNOWN = -0.4; // anything else: start at easy-medium

/** Keyword lexicon: resume skill / role words -> subject. */
export const SKILL_SUBJECTS: Record<Subject, string[]> = {
  DSA: ["data structure", "algorithm", "dsa", "leetcode", "codeforces", "codechef", "competitive programming", "problem solving", "c++", "cpp"],
  Java: ["java", "spring", "spring boot", "hibernate", "j2ee", "maven", "gradle", "jsp", "servlet"],
  OOPs: ["oop", "object oriented", "object-oriented", "java", "c++", "c#", "design pattern", "uml"],
  "Computer Networks": ["network", "tcp", "udp", "ccna", "http", "socket", "routing", "wireshark", "cisco"],
  "Operating Systems": ["operating system", "linux", "unix", "shell", "bash", "multithreading", "concurrency", "kernel", "embedded"],
  DBMS: ["sql", "mysql", "postgres", "postgresql", "mongodb", "database", "dbms", "oracle", "sqlite", "redis", "firebase", "nosql"],
  Python: ["python", "django", "flask", "fastapi", "pandas", "numpy", "scripting"],
  "Web Development": ["html", "css", "javascript", "typescript", "react", "next.js", "nextjs", "node", "express", "angular", "vue", "frontend", "front-end", "backend", "back-end", "full stack", "full-stack", "web", "tailwind", "rest api", "mern", "bootstrap"],
  "Machine Learning": ["machine learning", "deep learning", "tensorflow", "pytorch", "scikit", "sklearn", "keras", "nlp", "data science", "data scientist", "computer vision", "opencv", "ml", "ai", "artificial intelligence", "neural network", "data analyst", "statistics"],
  "Software Engineering": ["git", "github", "agile", "scrum", "testing", "jira", "sdlc", "junit", "selenium", "software engineer", "developer", "qa"],
  "Cloud & DevOps": ["aws", "azure", "gcp", "google cloud", "docker", "kubernetes", "devops", "jenkins", "ci/cd", "terraform", "cloud", "ansible", "github actions", "sre"],
};

function matches(text: string, keyword: string): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9+#])${escaped}($|[^a-z0-9+#])`, "i").test(text);
}

/** Which subjects a list of words points to (resume skills, a role title...). */
export function subjectsFor(words: string[]): Subject[] {
  const text = words.join(" | ").toLowerCase();
  return SUBJECTS.filter((subject) => SKILL_SUBJECTS[subject].some((keyword) => matches(text, keyword)));
}

/** 1 = on the resume, 0.6 = needed for the role / missing from the resume, 0 = not mentioned. */
export function relevanceFrom(resume: ResumeProfile | null): Record<Subject, number> {
  const out = Object.fromEntries(SUBJECTS.map((s) => [s, 0])) as Record<Subject, number>;
  if (!resume) return out;
  for (const s of subjectsFor([resume.role, ...resume.missing])) out[s] = 0.6;
  for (const s of subjectsFor(resume.skills)) out[s] = 1;
  return out;
}

export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
export const probability = (theta: number, level: Level) => sigmoid(theta - DIFFICULTY[level]);
export const updateTheta = (theta: number, level: Level, correct: boolean) =>
  Math.max(-3, Math.min(3, theta + K * ((correct ? 1 : 0) - probability(theta, level))));

export function levelName(theta: number): "Beginner" | "Intermediate" | "Advanced" {
  return theta < -0.5 ? "Beginner" : theta < 0.6 ? "Intermediate" : "Advanced";
}

export interface Pick { question: QuizQuestion; reason: string }
export interface Attempt { question: QuizQuestion; correct: boolean; thetaBefore: number; thetaAfter: number }
export interface SubjectReport { subject: Subject; asked: number; correct: number; theta: number; level: string; weakTopics: string[]; fromResume: boolean }

export class AdaptiveQuiz {
  readonly total: number;
  readonly subjects: Subject[];
  readonly theta: Record<Subject, number>;
  readonly relevance: Record<Subject, number>;
  readonly attempts: Attempt[] = [];
  private asked = new Set<number>();
  private random: () => number;

  constructor(options: { count: number; subject?: Subject; resume?: ResumeProfile | null; mastery?: MasteryMap; random?: () => number }) {
    this.random = options.random ?? Math.random;
    this.relevance = relevanceFrom(options.resume ?? null);
    this.subjects = options.subject ? [options.subject] : SUBJECTS.slice();
    this.theta = Object.fromEntries(SUBJECTS.map((s) => [
      s, options.mastery?.[s]?.theta ?? (this.relevance[s] >= 1 ? START_KNOWN : START_UNKNOWN),
    ])) as Record<Subject, number>;
    const available = QUESTION_BANK.filter((q) => this.subjects.includes(q.subject)).length;
    this.total = Math.min(options.count, available);
  }

  get done() { return this.attempts.length >= this.total; }

  private askedIn(subject: Subject) { return this.attempts.filter((a) => a.question.subject === subject).length; }

  /** Weighted choice of the next subject: resume relevance + weakness, spread out so one subject does not dominate. */
  private chooseSubject(): Subject | null {
    const open = this.subjects.filter((s) => QUESTION_BANK.some((q) => q.subject === s && !this.asked.has(q.id)));
    if (!open.length) return null;
    const lastTwo = this.attempts.slice(-2).map((a) => a.question.subject);
    const weights = open.map((s) => {
      const weakness = 1 - sigmoid(this.theta[s]);
      let w = (1 + 4 * this.relevance[s] + 1.5 * weakness) / (1 + 0.5 * this.askedIn(s));
      if (open.length > 1 && lastTwo.length === 2 && lastTwo.every((x) => x === s)) w *= 0.15;
      return w;
    });
    let r = this.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < open.length; i++) { r -= weights[i]; if (r <= 0) return open[i]; }
    return open[open.length - 1];
  }

  /** Next question: difficulty closest to the current ability (maximum information), preferring a weak topic. */
  next(): Pick | null {
    if (this.done) return null;
    const subject = this.chooseSubject();
    if (!subject) return null;
    const theta = this.theta[subject];
    const seenTopics = new Set(this.attempts.filter((a) => a.question.subject === subject).map((a) => a.question.topic));
    const wrongTopics = new Set(this.attempts.filter((a) => a.question.subject === subject && !a.correct).map((a) => a.question.topic));
    let best: QuizQuestion | null = null;
    let bestScore = Infinity;
    for (const q of QUESTION_BANK) {
      if (q.subject !== subject || this.asked.has(q.id)) continue;
      let score = Math.abs(DIFFICULTY[q.level] - theta) + this.random() * 0.3;
      if (wrongTopics.has(q.topic)) score -= 0.5; // revisit a topic they got wrong
      else if (seenTopics.has(q.topic)) score += 0.3; // otherwise cover new topics
      if (score < bestScore) { bestScore = score; best = q; }
    }
    if (!best) return null;
    this.asked.add(best.id);
    return { question: shuffleOptions(best), reason: this.reasonFor(best, wrongTopics) };
  }

  private reasonFor(q: QuizQuestion, wrongTopics: Set<string>): string {
    const last = this.attempts[this.attempts.length - 1];
    if (wrongTopics.has(q.topic)) return `Revisiting ${q.topic}: you missed it earlier`;
    if (last && last.question.subject === q.subject) return last.correct ? `You got the last one right, so a ${q.level} one` : `Last one was missed, so a ${q.level} one`;
    if (this.relevance[q.subject] >= 1) return `${q.subject} is on your resume`;
    if (this.relevance[q.subject] > 0) return `${q.subject} matters for your target role`;
    return `Matched to your ${levelName(this.theta[q.subject]).toLowerCase()} level`;
  }

  /** Record an answer and update ability for that subject. */
  record(question: QuizQuestion, correct: boolean) {
    const before = this.theta[question.subject];
    const after = updateTheta(before, question.level, correct);
    this.theta[question.subject] = after;
    this.attempts.push({ question, correct, thetaBefore: before, thetaAfter: after });
  }

  report(): SubjectReport[] {
    const used = Array.from(new Set(this.attempts.map((a) => a.question.subject)));
    return used.map((subject) => {
      const mine = this.attempts.filter((a) => a.question.subject === subject);
      return {
        subject, asked: mine.length, correct: mine.filter((a) => a.correct).length,
        theta: Math.round(this.theta[subject] * 100) / 100, level: levelName(this.theta[subject]),
        weakTopics: Array.from(new Set(mine.filter((a) => !a.correct).map((a) => a.question.topic))),
        fromResume: this.relevance[subject] >= 1,
      };
    }).sort((a, b) => a.theta - b.theta);
  }

  /** Merge this quiz into the saved mastery map. */
  mastery(previous: MasteryMap): MasteryMap {
    const out = { ...previous };
    for (const r of this.report()) {
      const old = previous[r.subject];
      out[r.subject] = { theta: this.theta[r.subject], answered: (old?.answered ?? 0) + r.asked, correct: (old?.correct ?? 0) + r.correct, updatedAt: Date.now() };
    }
    return out;
  }
}

/** One short line on what to study next. */
export function recommendation(report: SubjectReport[]): string {
  if (!report.length) return "";
  const weak = report.filter((r) => r.level === "Beginner");
  const strong = report.filter((r) => r.level === "Advanced").map((r) => r.subject);
  const parts: string[] = [];
  if (weak.length) parts.push(`Focus next on ${weak.map((r) => r.weakTopics.length ? `${r.subject} (${r.weakTopics.slice(0, 2).join(", ")})` : r.subject).join(", ")}.`);
  else parts.push(`Your weakest area right now is ${report[0].subject}${report[0].weakTopics.length ? ` (${report[0].weakTopics.slice(0, 2).join(", ")})` : ""}.`);
  if (strong.length) parts.push(`Strong: ${strong.join(", ")}. The next quiz will start you on harder questions there.`);
  return parts.join(" ");
}
