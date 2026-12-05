import type { AnswerEvaluation } from "@/services/api";
import type { Ask } from "../interviewPlan";
import { STAR_HINT } from "../behaviouralBank";
import { scoreAnswer, type AnswerModel } from "./answerScorer";
import trained from "./answerModel.json";

const model = trained as AnswerModel;

/**
 * Marks one interview answer with the trained NLP model, in the browser (no server, no AI key).
 * Technical questions compare the answer with the ideal answer; role questions use their tip as the reference;
 * general behavioural questions are scored on the STAR structure.
 */
export function evaluateWithNlp(ask: Ask, answer: string): AnswerEvaluation {
  const reference = ask.ideal || (ask.hint && ask.hint !== STAR_HINT ? ask.hint : undefined);
  const result = scoreAnswer({ question: ask.q, answer: answer.slice(0, 4000), reference, kind: reference ? "technical" : "behavioural" }, model);
  return { ...result, available: true };
}
