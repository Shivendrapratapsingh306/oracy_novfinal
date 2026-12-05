/**
 * Trains the NLP answer-scoring model used in the video interview.
 *
 * Run inside frontend/:   npm run train:answers
 *   (= node --experimental-strip-types scripts/train-answer-model.mts)
 *
 * 1. Builds graded training answers for every question of the technical bank (100 questions with ideal answers)
 *    and the behavioural bank: full answers, partial answers, vague answers, off-topic answers, "I don't know",
 *    STAR stories with parts missing. Each answer gets a mark 0-10 from how much correct content it really holds.
 * 2. Turns every answer into 15 NLP features (answerScorer.ts).
 * 3. Fits two linear regression models (technical, behavioural) with ridge regression, solved from scratch.
 * 4. Tests on questions the model never saw (split by question) and writes the model + a report.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TECH_BANK } from "../src/features/interview/technicalBank.ts";
import { BEHAVIOURAL } from "../src/features/interview/behaviouralBank.ts";
import { FEATURE_NAMES, contentTerms, extractFeatures, keyPoints, predict, type AnswerModel, type Kind, type LinearModel } from "../src/features/interview/nlp/answerScorer.ts";

const here = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(here, "..", "src", "features", "interview", "nlp");
const DATA_CSV = join(here, "data", "answer_training_data.csv");

// ---------- seeded random numbers, so every run gives the same model ----------
let seed = 42;
const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
const chance = (p: number) => rand() < p;
const shuffle = <T,>(items: readonly T[]): T[] => { const c = items.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; };
const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
const clamp = (x: number, lo = 0, hi = 10) => Math.min(hi, Math.max(lo, x));

// ---------- building graded answers ----------
const FLUFF = ["this is a very important concept and it is asked in many interviews", "it is used in a lot of real world systems",
  "i studied this in my college course last semester", "it depends on the situation and the use case", "there are many advantages and disadvantages of it",
  "big companies use this a lot in production", "it is a basic topic that every engineer should know", "i think it is quite useful in practice"];
const EXAMPLES = ["for example in my college project we saw this when many users used the app at the same time",
  "for instance in a banking system this decides how two requests are handled", "for example when i built a small web app this came up while testing",
  "let's say a server gets thousands of requests, then this matters a lot"];
const REASONS = ["this matters because it keeps the system correct and fast", "we do this so that the program does not waste resources",
  "this is why it is preferred in real systems", "because otherwise the data can become inconsistent"];
const FILLERS = ["um", "uh", "basically", "actually", "you know", "like"];
const UNSURE = ["i am not sure about this one", "i don't know the exact answer", "sorry i can't remember this", "i have no idea about this topic"];

/** Make text look like speech-to-text: lower case, mostly no punctuation, some fillers. */
function speechify(text: string, fillerRate: number): string {
  const words = text.toLowerCase().replace(/[.,;:()?"]/g, chance(0.7) ? "" : "$&").split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const w of words) { if (chance(fillerRate)) out.push(pick(FILLERS)); out.push(w); }
  return out.join(" ");
}

function clauses(ideal: string): string[] {
  const parts = ideal.split(/(?<=[.;])\s+|;\s*|,\s+/).map((p) => p.trim()).filter((p) => p.split(/\s+/).length >= 3);
  return parts.length ? parts : [ideal];
}

function dropWords(text: string, rate: number): string {
  return text.split(/\s+/).filter(() => !chance(rate)).join(" ");
}

interface Sample { kind: Kind; question: string; reference?: string; answer: string; label: number; variant: string; group: string }

function technicalSamples(q: (typeof TECH_BANK)[number], others: typeof TECH_BANK): Sample[] {
  const parts = clauses(q.ideal);
  const samples: Sample[] = [];
  const add = (variant: string, answer: string, label: number, fillerRate = 0.03) =>
    samples.push({ kind: "technical", question: q.q, reference: q.ideal, answer: speechify(answer, fillerRate), label: clamp(label + 0.4 * gauss()), variant, group: q.q });

  for (let r = 0; r < 3; r++) {
    // in-topic answers with a known share of the correct content
    for (const keep of [1, 0.75, 0.5, 0.25]) {
      const kept = shuffle(parts).slice(0, Math.max(1, Math.round(parts.length * keep)));
      const frac = kept.length / parts.length;
      const example = chance(0.5), reason = chance(0.5), fluff = chance(0.6);
      const pieces = [...kept, ...(fluff ? [pick(FLUFF)] : []), ...(reason ? [pick(REASONS)] : []), ...(example ? [pick(EXAMPLES)] : [])];
      add(`keep-${keep}`, pieces.join(". "), 1.5 + 6.5 * frac + (example ? 0.9 : 0) + (reason ? 0.6 : 0) - (fluff && frac < 0.5 ? 0.3 : 0), chance(0.3) ? 0.12 : 0.03);
    }
    // same meaning, some words lost (speech recognition / own wording)
    add("paraphrase", dropWords(q.ideal, 0.25) + ". " + pick(REASONS), 7.5);
    // vague talk that only repeats the question
    add("vague", `${q.q.replace(/\?$/, "")} is ${pick(FLUFF)}. ${pick(FLUFF)}. ${pick(FLUFF)}`, 2);
    // a correct answer to a different question
    const sameTopic = others.filter((o) => o.topic === q.topic && o.q !== q.q);
    const otherTopic = others.filter((o) => o.topic !== q.topic);
    add("same-topic-wrong", `${pick(sameTopic).ideal} ${pick(FLUFF)}`, 1.5);
    add("off-topic", `${pick(otherTopic).ideal} ${pick(FLUFF)}`, 0.8);
    // does not know
    add("unsure", `${pick(UNSURE)}. ${chance(0.5) ? pick(FLUFF) : ""} ${chance(0.5) ? parts[0] : ""}`, chance(0.5) ? 1 : 0.3);
  }
  return samples;
}

const SITUATIONS = ["during my internship last year there was a situation where i had to deal with this", "in my third year we had a college project with a team of four",
  "while i was working on my final year project with three friends", "at my previous internship at a small startup we were close to a release"];
const TASKS = ["my goal was to deliver the feature before the deadline", "i was responsible for the backend part and had to fix it quickly",
  "the challenge was that we had only two days left", "my role was to make sure the demo worked for the client"];
const ACTIONS = ["i first listened to everyone and wrote down the options", "then i set up a short meeting and we compared the trade offs",
  "i took ownership of the testing and fixed the main bugs myself", "i asked my mentor for feedback and changed my plan", "i split the work into small tasks and tracked them daily"];
const RESULTS = ["as a result we delivered on time and the demo went well", "finally the bug count dropped by 40 percent",
  "in the end we finished two days early and the team got good feedback", "this improved the response time by 30 percent"];
const LEARNINGS = ["i learned that early communication saves a lot of time", "next time i would ask for help earlier", "this taught me to plan for risks from day one"];
const PLATITUDES = ["i am a hard working person and a good team player", "i always give my best in every situation",
  "i believe communication is very important in a team", "i am a quick learner and i adapt to anything"];

function theme(question: string): string {
  const m = question.match(/(?:time|situation where|example of when|decision) (?:you |when you )?(.+?)[.?]/i);
  return (m ? m[1] : question.replace(/^(tell me about|describe|give an example of)\s*/i, "")).toLowerCase().replace(/\byour\b/g, "my").replace(/\byou\b/g, "i");
}

function behaviouralSamples(question: string): Sample[] {
  const samples: Sample[] = [];
  const add = (variant: string, answer: string, label: number, fillerRate = 0.04) =>
    samples.push({ kind: "behavioural", question, answer: speechify(answer, fillerRate), label: clamp(label + 0.4 * gauss()), variant, group: question });
  for (let r = 0; r < 14; r++) {
    const sit = chance(0.7), task = chance(0.6), act = chance(0.8) ? (chance(0.6) ? 2 : 1) : 0, res = chance(0.65), num = res && chance(0.6), learn = chance(0.5), onTheme = chance(0.8);
    const pieces = [
      ...(onTheme ? [`this was a time when i ${theme(question)}`] : []),
      ...(sit ? [pick(SITUATIONS)] : []), ...(task ? [pick(TASKS)] : []), ...shuffle(ACTIONS).slice(0, act),
      ...(res ? [num ? pick(RESULTS.filter((x) => /\d/.test(x))) : pick(RESULTS.filter((x) => !/\d/.test(x)))] : []), ...(learn ? [pick(LEARNINGS)] : []),
    ];
    if (pieces.length < 2) pieces.push(pick(PLATITUDES));
    const label = 0.8 + (onTheme ? 1.2 : 0) + (sit ? 1.3 : 0) + (task ? 1 : 0) + act * 1.3 + (res ? 1.2 : 0) + (num ? 0.6 : 0) + (learn ? 0.8 : 0);
    add("star", pieces.join(". "), label, chance(0.3) ? 0.12 : 0.04);
  }
  for (let r = 0; r < 3; r++) {
    add("platitudes", shuffle(PLATITUDES).slice(0, 3).join(". "), 2);
    add("technical-instead", `${pick(TECH_BANK).ideal}`, 1);
    add("unsure", `${pick(UNSURE)}. ${chance(0.5) ? pick(PLATITUDES) : ""}`, 0.4);
  }
  return samples;
}

// ---------- IDF from the reference texts ----------
function buildIdf(): { idf: Record<string, number>; fallback: number } {
  const docs = [...TECH_BANK.flatMap((q) => [q.q, q.ideal]), ...BEHAVIOURAL, ...SITUATIONS, ...TASKS, ...ACTIONS, ...RESULTS, ...LEARNINGS, ...FLUFF, ...PLATITUDES];
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(contentTerms(d))) df.set(t, (df.get(t) ?? 0) + 1);
  const n = docs.length;
  const idf: Record<string, number> = {};
  for (const [t, c] of [...df.entries()].sort()) idf[t] = Math.round((Math.log((1 + n) / (1 + c)) + 1) * 1e4) / 1e4;
  return { idf, fallback: Math.round((Math.log(1 + n) + 1) * 1e4) / 1e4 };
}

// ---------- ridge regression, solved from scratch ----------
function solve(a: number[][], b: number[]): number[] {
  // Gaussian elimination with partial pivoting
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** w = (X^T X + lambda I)^-1 X^T y on standardised features; the bias is the mean label. */
function fitRidge(x: number[][], y: number[], lambda = 1): LinearModel {
  const d = x[0].length;
  const mean = Array.from({ length: d }, (_, j) => x.reduce((s, row) => s + row[j], 0) / x.length);
  const std = Array.from({ length: d }, (_, j) => Math.sqrt(x.reduce((s, row) => s + (row[j] - mean[j]) ** 2, 0) / x.length) || 1);
  const z = x.map((row) => row.map((v, j) => (v - mean[j]) / std[j]));
  const bias = y.reduce((s, v) => s + v, 0) / y.length;
  const xtx = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => z.reduce((s, row) => s + row[i] * row[j], 0) + (i === j ? lambda : 0)));
  const xty = Array.from({ length: d }, (_, i) => z.reduce((s, row, k) => s + row[i] * (y[k] - bias), 0));
  const r = (v: number) => Math.round(v * 1e5) / 1e5;
  return { weights: solve(xtx, xty).map(r), bias: r(bias), mean: mean.map(r), std: std.map(r) };
}

function metrics(model: LinearModel, x: number[][], y: number[], trainMean: number) {
  const p = x.map((row) => clamp(predict(model, row)));
  const err = p.map((v, i) => v - y[i]);
  const mae = err.reduce((s, e) => s + Math.abs(e), 0) / y.length;
  const rmse = Math.sqrt(err.reduce((s, e) => s + e * e, 0) / y.length);
  const my = y.reduce((s, v) => s + v, 0) / y.length;
  const r2 = 1 - err.reduce((s, e) => s + e * e, 0) / y.reduce((s, v) => s + (v - my) ** 2, 0);
  const mp = p.reduce((s, v) => s + v, 0) / p.length;
  const pearson = p.reduce((s, v, i) => s + (v - mp) * (y[i] - my), 0) / Math.sqrt(p.reduce((s, v) => s + (v - mp) ** 2, 0) * y.reduce((s, v) => s + (v - my) ** 2, 0));
  const band = (v: number) => (Math.round(v) >= 8 ? 3 : Math.round(v) >= 6 ? 2 : Math.round(v) >= 4 ? 1 : 0);
  const bandAccuracy = p.filter((v, i) => band(v) === band(y[i])).length / y.length;
  const baseline = y.reduce((s, v) => s + Math.abs(v - trainMean), 0) / y.length;
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  return { test_answers: y.length, mae: r3(mae), rmse: r3(rmse), r2: r3(r2), pearson: r3(pearson), verdict_band_accuracy: r3(bandAccuracy), baseline_mae: r3(baseline) };
}

// ---------- main ----------
const { idf, fallback } = buildIdf();
const techQuestions = shuffle(TECH_BANK);
const techCut = Math.round(techQuestions.length * 0.8);
const behQuestions = shuffle(BEHAVIOURAL);
const behCut = Math.round(behQuestions.length * 0.8);

const techTrainQ = new Set(techQuestions.slice(0, techCut).map((q) => q.q));
const behTrainQ = new Set(behQuestions.slice(0, behCut));
const samples = [...TECH_BANK.flatMap((q) => technicalSamples(q, TECH_BANK)), ...BEHAVIOURAL.flatMap((q) => behaviouralSamples(q))];

const rows = samples.map((s) => ({ ...s, features: extractFeatures({ question: s.question, answer: s.answer, reference: s.reference, kind: s.kind }, idf, fallback) }));
const split = (kind: Kind, train: boolean) => rows.filter((r) => r.kind === kind && (kind === "technical" ? techTrainQ : behTrainQ).has(r.group) === train);

const result: Record<string, unknown> = {};
const models: Partial<Record<Kind, LinearModel>> = {};
for (const kind of ["technical", "behavioural"] as const) {
  const train = split(kind, true), test = split(kind, false);
  const model = fitRidge(train.map((r) => r.features), train.map((r) => r.label));
  models[kind] = model;
  const trainMean = train.reduce((s, r) => s + r.label, 0) / train.length;
  result[kind] = { train_answers: train.length, train_questions: kind === "technical" ? techCut : behCut, test_questions: kind === "technical" ? techQuestions.length - techCut : behQuestions.length - behCut, ...metrics(model, test.map((r) => r.features), test.map((r) => r.label), trainMean) };
}

const answerModel: AnswerModel = {
  version: 1,
  features: [...FEATURE_NAMES],
  idf,
  default_idf: fallback,
  technical: models.technical!,
  behavioural: models.behavioural!,
  metrics: result,
};
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, "answerModel.json"), JSON.stringify(answerModel) + "\n");

mkdirSync(dirname(DATA_CSV), { recursive: true });
const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
writeFileSync(DATA_CSV, ["kind,split,variant,label,question,answer", ...rows.map((r) => [r.kind, (r.kind === "technical" ? techTrainQ : behTrainQ).has(r.group) ? "train" : "test", r.variant, r.label.toFixed(2), esc(r.question), esc(r.answer)].join(","))].join("\n") + "\n");

const lines = ["# Answer scoring model: training report", "", "Trained with `npm run train:answers` (scripts/train-answer-model.mts).", "",
  "Algorithm: 15 NLP features (TF-IDF cosine, key-term coverage, bigram overlap, discourse cues) + ridge linear regression, one model for technical and one for behavioural answers.", "",
  `Training data: ${samples.length} generated answers (${rows.filter((r) => r.kind === "technical").length} technical, ${rows.filter((r) => r.kind === "behavioural").length} behavioural), split by question so test questions are never seen in training.`, "",
  "| Model | Train answers | Test answers | MAE (marks) | RMSE | R² | Pearson r | Verdict band accuracy | Baseline MAE |", "|---|---|---|---|---|---|---|---|---|"];
for (const kind of ["technical", "behavioural"] as const) {
  const m = result[kind] as Record<string, number>;
  lines.push(`| ${kind} | ${m.train_answers} | ${m.test_answers} | ${m.mae} | ${m.rmse} | ${m.r2} | ${m.pearson} | ${(m.verdict_band_accuracy * 100).toFixed(1)}% | ${m.baseline_mae} |`);
}
lines.push("", "MAE = average difference from the true mark (out of 10). Baseline = always guessing the average mark.", "",
  "Note: the answers are generated from the question bank, so real spoken answers will score less accurately. Labels follow how much of the correct content an answer holds, plus examples and reasoning.", "",
  "## Feature weights (standardised)", "", "| Feature | Technical | Behavioural |", "|---|---|---|",
  ...FEATURE_NAMES.map((name, i) => `| ${name} | ${models.technical!.weights[i].toFixed(3)} | ${models.behavioural!.weights[i].toFixed(3)} |`), "");
writeFileSync(join(OUT_DIR, "TRAINING_REPORT.md"), lines.join("\n"));

console.log(`Answers: ${samples.length} | idf words: ${Object.keys(idf).length}`);
for (const kind of ["technical", "behavioural"] as const) console.log(kind, JSON.stringify(result[kind]));
console.log("Sample key points:", keyPoints(TECH_BANK[0].ideal));
