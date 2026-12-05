/**
 * NLP answer scorer (no LLM, no ML library). Runs in the browser and in the training script.
 *
 * Steps for one answer:
 * 1. Preprocess: lowercase, tokenize, remove stop words, stem.
 * 2. Compare with the reference (ideal) answer: TF-IDF cosine similarity, key-term coverage, bigram overlap.
 * 3. Compare with the question: TF-IDF cosine similarity (is the answer on topic?).
 * 4. Count discourse cues: examples, reasoning words ("because", "so that"), STAR parts, numbers, fillers.
 * 5. A linear regression model (trained by scripts/train-answer-model.mts) turns these 15 features into marks 0-10.
 *
 * This file has no imports on purpose, so Node can run it directly for training.
 */

export const FEATURE_NAMES = [
  "ref_similarity", "key_coverage", "bigram_overlap", "question_similarity", "length", "very_short",
  "example", "reasoning", "star", "numbers", "first_person", "filler", "uncertainty", "diversity", "learning",
] as const;

export type Kind = "technical" | "behavioural";

export interface LinearModel { weights: number[]; bias: number; mean: number[]; std: number[] }
export interface AnswerModel {
  version: number;
  features: string[];
  idf: Record<string, number>;
  default_idf: number;
  technical: LinearModel;
  behavioural: LinearModel;
  metrics?: Record<string, unknown>;
}

export interface NlpEvaluation {
  available: true;
  source: "nlp";
  score: number;
  verdict: "Strong" | "Good" | "Needs improvement" | "Weak";
  criteria: Record<"accuracy" | "depth" | "structure" | "communication" | "relevance", number>;
  correct: string;
  missing: string;
  strengths: string[];
  improvements: string[];
  key_points: string[];
  better_answer: string;
  follow_up: string;
  features: Record<string, number>;
}

// ---------- 1. preprocessing ----------
const STOPWORDS = new Set(`a about above after again against all am an and any are as at be because been before being below
between both but by can could did do does doing down during each few for from further had has have having he her here hers
him his how i if in into is it its itself just me more most my myself no nor not now of off on once only or other our ours
out over own same she should so some such than that the their theirs them then there these they this those through to too
under until up very was we were what when where which while who whom why will with would you your yours also using used use
etc via per like well yeah okay ok um uh umm hmm basically actually really thing things get got one`.split(/\s+/));

export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().replace(/[‘’]/g, "'").match(/[a-z0-9][a-z0-9+#.']*/g) ?? []) {
    const token = raw.replace(/[.']+$/g, "").replace(/'s$/, "");
    if (token) out.push(token);
  }
  return out;
}

const SUFFIXES = ["ational", "ization", "ations", "ation", "ments", "ment", "ingly", "ness", "ities", "ity",
  "ings", "ing", "ies", "ers", "er", "ed", "es", "ly", "s"];

/** Light suffix-stripping stemmer (simplified Porter idea): scheduling/scheduled/schedules -> schedul. */
export function stem(word: string): string {
  if (word.length <= 4 || !/^[a-z]+$/.test(word)) return word;
  for (const suffix of SUFFIXES) {
    if (suffix === "s" && /(ss|us|is)$/.test(word)) continue; // process, status, analysis keep their s
    if (word.endsWith(suffix) && word.length - suffix.length >= 3) {
      let base = word.slice(0, -suffix.length);
      if (suffix === "ies") base += "y";
      if (["ing", "ed", "er", "ers", "ings"].includes(suffix) && base.length > 3 && base.at(-1) === base.at(-2) && !"ls".includes(base.at(-1) ?? "")) {
        base = base.slice(0, -1);
      }
      return base;
    }
  }
  return word;
}

export function contentTerms(text: string): string[] {
  return tokenize(text).filter((t) => !STOPWORDS.has(t) && t.length > 1 && !/^\d+$/.test(t)).map(stem);
}

function bigrams(terms: string[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + 1 < terms.length; i++) out.add(`${terms[i]} ${terms[i + 1]}`);
  return out;
}

// ---------- 2. TF-IDF ----------
type Vector = Map<string, number>;

export function tfidf(terms: string[], idf: Record<string, number>, fallback: number): Vector {
  const counts = new Map<string, number>();
  for (const t of terms) counts.set(t, (counts.get(t) ?? 0) + 1);
  const vector: Vector = new Map();
  let length = 0;
  for (const [t, c] of counts) {
    const value = (1 + Math.log(c)) * (idf[t] ?? fallback);
    vector.set(t, value);
    length += value * value;
  }
  length = Math.sqrt(length);
  if (length) for (const [t, v] of vector) vector.set(t, v / length);
  return vector;
}

export function cosine(a: Vector, b: Vector): number {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [t, v] of small) dot += v * (big.get(t) ?? 0);
  return dot;
}

/** The most informative words of the reference answer (highest TF-IDF weight). */
export function keyTerms(reference: string, idf: Record<string, number>, fallback: number, k = 8): string[] {
  const vector = tfidf(contentTerms(reference).filter((t) => t.length >= 3), idf, fallback);
  return [...vector.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, k).map(([t]) => t);
}

/** The reference answer split into short points (clauses). */
export function keyPoints(reference: string, limit = 4): string[] {
  let parts = reference.split(/(?<=[.;])\s+|;\s*/).map((p) => p.trim().replace(/[.;]$/, "")).filter(Boolean);
  if (parts.length < 3) parts = parts.flatMap((p) => p.split(/,\s+(?:and\s+|but\s+)?/));
  return parts.map((p) => p.trim()).filter((p) => contentTerms(p).length >= 2).slice(0, limit);
}

// ---------- 3. features ----------
const has = (text: string, re: RegExp) => (re.test(text) ? 1 : 0);
const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;
const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

const EXAMPLE_RE = /\b(for example|for instance|e\.?g\.?|such as|like when|let's say|lets say|suppose|imagine|in my project|in one project|consider)\b/;
const REASON_RE = /\b(because|so that|therefore|which means|that means|since|as a result|this is why|that is why|hence|due to|in order to|thus)\b/g;
const SITUATION_RE = /\b(when i|while i|during|at my|in my (?:last|previous|final|second|third)|last (?:year|semester|month)|once|project|internship|in college|team of)\b/;
const TASK_RE = /\b(goal|task|responsible|needed to|had to|target|deadline|my role|was asked|challenge|problem was)\b/;
const RESULT_RE = /\b(result|outcome|improved|reduced|increased|saved|finally|in the end|delivered|achieved|won|completed|on time|feedback was)\b/;
const NUMBER_RE = /\d|\b(one|two|three|four|five|ten|twenty|hundred|thousand|percent|half|double|twice)\b/;
const FILLER_RE = /\b(um+|uh+|hmm+|basically|actually|literally|you know|i mean|sort of|kind of)\b/g;
const UNSURE_RE = /\b(don'?t know|do not know|not sure|no idea|can'?t remember|cannot remember|i forgot|skip this|pass on this)\b/;
const LEARN_RE = /\b(learn(?:ed|t)?|lesson|next time|differently|realis(?:e|ed)|realiz(?:e|ed)|taught me|now i)\b/;

export interface FeatureInput { question: string; answer: string; reference?: string; kind: Kind }

export function extractFeatures(input: FeatureInput, idf: Record<string, number>, fallback: number): number[] {
  const text = input.answer.toLowerCase();
  const words = tokenize(text);
  const n = Math.max(words.length, 1);
  const answerTerms = contentTerms(text);
  const answerVector = tfidf(answerTerms, idf, fallback);
  const answerSet = new Set(answerTerms);

  let refSim = 0, coverage = 0, bigramOverlap = 0;
  if (input.reference) {
    const refTerms = contentTerms(input.reference);
    refSim = cosine(answerVector, tfidf(refTerms, idf, fallback));
    const keys = keyTerms(input.reference, idf, fallback);
    coverage = keys.length ? keys.filter((k) => answerSet.has(k)).length / keys.length : 0;
    const refBigrams = bigrams(refTerms);
    const answerBigrams = bigrams(answerTerms);
    bigramOverlap = refBigrams.size ? [...refBigrams].filter((b) => answerBigrams.has(b)).length / refBigrams.size : 0;
  }
  const questionSim = cosine(answerVector, tfidf(contentTerms(input.question), idf, fallback));
  const iCount = words.filter((w) => w === "i").length;
  const star = (has(text, SITUATION_RE) + has(text, TASK_RE) + (iCount >= 2 ? 1 : 0) + has(text, RESULT_RE)) / 4;

  return [
    refSim,
    coverage,
    bigramOverlap,
    questionSim,
    clamp(words.length / 90),
    words.length < 25 ? 1 : 0,
    has(text, EXAMPLE_RE),
    clamp(count(text, REASON_RE) / 3),
    star,
    has(text, NUMBER_RE),
    clamp((iCount + count(text, /\b(my|me)\b/g)) / n * 10),
    clamp(count(text, FILLER_RE) / n * 10),
    has(text, UNSURE_RE),
    new Set(words).size / n,
    has(text, LEARN_RE),
  ];
}

// ---------- 4. linear regression ----------
export function predict(model: LinearModel, features: number[]): number {
  let y = model.bias;
  features.forEach((x, i) => { y += model.weights[i] * ((x - model.mean[i]) / (model.std[i] || 1)); });
  return y;
}

// ---------- 5. full evaluation with feedback ----------
/** The original word in the text for a stemmed term ("schedul" -> "scheduling"). */
function surfaceWord(term: string | undefined, text: string): string {
  if (!term) return "this";
  return tokenize(text).find((word) => stem(word) === term) ?? term;
}

const verdictFor = (score: number): NlpEvaluation["verdict"] =>
  score >= 8 ? "Strong" : score >= 6 ? "Good" : score >= 4 ? "Needs improvement" : "Weak";
const ten = (x: number) => Math.round(10 * clamp(x));

export function scoreAnswer(input: FeatureInput, model: AnswerModel): NlpEvaluation {
  const words = tokenize(input.answer).length;
  const reference = input.kind === "technical" ? input.reference : undefined;
  const f = extractFeatures({ ...input, reference }, model.idf, model.default_idf);
  const named = Object.fromEntries(FEATURE_NAMES.map((name, i) => [name, Math.round(f[i] * 1000) / 1000]));
  const [refSim, coverage, , qSim, length, , example, reasoning, star, numbers, firstPerson, filler, unsure, diversity, learning] = f;

  const raw = predict(input.kind === "technical" && reference ? model.technical : model.behavioural, f);
  const score = words < 12 ? 0 : Math.round(clamp(raw, 0, 10));

  const communication = ten((1 - filler * 1.5) * (0.6 + 0.4 * diversity));
  const criteria = reference
    ? { accuracy: ten(0.6 * coverage + 0.4 * clamp(refSim / 0.45)), depth: ten(0.35 * example + 0.35 * reasoning + 0.3 * length),
        structure: ten(0.5 * reasoning + 0.5 * clamp(words / 60)), communication, relevance: ten(qSim / 0.3) }
    : { accuracy: ten(0.4 * numbers + 0.3 * firstPerson + 0.3 * star), depth: ten(0.4 * learning + 0.3 * star + 0.3 * length),
        structure: ten(star), communication, relevance: ten(qSim / 0.25) };

  const answerSet = new Set(contentTerms(input.answer));
  const points = reference ? keyPoints(reference) : [];
  const covered = points.filter((p) => { const t = contentTerms(p); return t.filter((x) => answerSet.has(x)).length / t.length >= 0.5; });
  const missed = points.filter((p) => !covered.includes(p));
  const starParts: [string, boolean][] = [["the situation", has(input.answer.toLowerCase(), SITUATION_RE) === 1],
    ["your task or goal", has(input.answer.toLowerCase(), TASK_RE) === 1], ["what you did (I ...)", firstPerson > 0.2],
    ["the result", has(input.answer.toLowerCase(), RESULT_RE) === 1], ["what you learned", learning === 1]];

  const strengths: string[] = [];
  const improvements: string[] = [];
  if (reference && coverage >= 0.5) strengths.push("You used the key terms an interviewer listens for.");
  if (!reference && star >= 0.75) strengths.push("Your story follows the STAR structure.");
  if (example) strengths.push("You gave an example.");
  if (reasoning >= 0.34) strengths.push("You explained why, not only what.");
  if (numbers && !reference) strengths.push("You backed your story with numbers.");
  if (filler < 0.1 && words >= 25) strengths.push("Clear speech with few filler words.");
  if (words < 25) improvements.push("Speak for 30 to 60 seconds: the idea, the reason, and an example.");
  if (reference && missed.length) improvements.push(`Cover: ${missed[0]}.`);
  if (!example) improvements.push("Add one concrete example.");
  if (reasoning < 0.34) improvements.push("Say why it works, using words like 'because' or 'so that'.");
  if (!reference && !numbers) improvements.push("Add a measurable result (a number, %, or time saved).");
  if (filler >= 0.2) improvements.push("Cut filler words like 'um' and 'basically'.");
  if (unsure) improvements.push("If unsure, say what you do know and how you would find the rest.");

  const correct = words < 3 ? "Nothing to assess yet."
    : reference ? (covered.length ? `You covered: ${covered.join("; ")}.` : coverage > 0 ? "You touched on some of the right terms, but not a full point." : "Your answer did not match the expected concepts.")
      : `Your story included ${starParts.filter(([, ok]) => ok).map(([name]) => name).join(", ") || "few STAR parts"}.`;
  const missing = words < 12 ? `Your answer was only ${words} word${words === 1 ? "" : "s"}. Give a full answer: the idea, the reason, and an example.`
    : reference ? (missed.length ? `Not covered: ${missed.join("; ")}.` : "You covered all the main points.")
      : (starParts.some(([, ok]) => !ok) ? `Add ${starParts.filter(([, ok]) => !ok).map(([name]) => name).join(", ")}.` : "All STAR parts were there.");

  return {
    available: true,
    source: "nlp",
    score,
    verdict: verdictFor(score),
    criteria,
    correct,
    missing,
    strengths: strengths.slice(0, 3),
    improvements: improvements.slice(0, 3),
    key_points: reference ? points : ["Situation: where and when", "Task: your goal", "Action: what you did, using 'I'", "Result: a number, and what you learned"],
    better_answer: reference ?? "Situation and task in one or two lines, then two or three things you did yourself, then the result with a number, and one lesson you learned.",
    follow_up: reference ? `Can you give a real example where ${surfaceWord(keyTerms(reference, model.idf, model.default_idf, 1)[0], reference)} matters?` : "What would you do differently if it happened again?",
    features: named,
  };
}
