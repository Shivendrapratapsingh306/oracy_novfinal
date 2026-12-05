import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Offline interviewer used when no AI key is configured: reads questions with the browser's voice,
 * listens for the end of the answer (a few seconds of silence after speaking), asks one follow-up
 * when an answer is very short, and moves on by itself, so it still feels like a conversation.
 */
export interface OfflineCallbacks {
  onInterviewerSpeaking: (speaking: boolean) => void;
  onInterviewerText: (text: string, isQuestion: boolean) => void;
  /** Words recognised so far in the current answer (from the analysis server). */
  answerWords: () => number;
  /** Microphone loudness 0..1. */
  level: () => number;
  onEnd: () => void;
  /** The candidate finished speaking. `movingOn` is false when a follow-up question is coming for the same question. */
  onAnswerEnd?: (movingOn: boolean) => void;
  /**
   * Personalised mode: called after each answer (after onAnswerEnd) to get the next thing to say, already
   * adapted to that answer and including its own lead-in. Return null to end the interview.
   */
  nextQuestion?: () => string | null;
}

export const THINK_SECONDS = 10;
export const ANSWER_SECONDS = 60;
export type AnswerPhase = "idle" | "think" | "answer";
const ACKS = ["Thank you.", "Got it, thanks.", "Okay, that's helpful.", "Thanks for sharing that.", "Understood."];

export function useOfflineInterviewer() {
  const [voiceOk, setVoiceOk] = useState(true);
  const [step, setStep] = useState(0);
  const [awaiting, setAwaiting] = useState(false);
  const [phase, setPhase] = useState<AnswerPhase>("idle");
  const [remaining, setRemaining] = useState(0);
  const timer = useRef<number>();
  const active = useRef(false);
  const callbacksRef = useRef<OfflineCallbacks>();
  const questionsRef = useRef<string[]>([]);
  const indexRef = useRef(0);
  const skipRef = useRef<() => void>();

  const stop = useCallback(() => {
    active.current = false;
    window.clearInterval(timer.current);
    setPhase("idle");
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  useEffect(() => stop, [stop]);

  const speak = useCallback((text: string, done: () => void) => {
    const cb = callbacksRef.current!;
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance !== "function") {
      setVoiceOk(false);
      done();
      return;
    }
    const synthesis = window.speechSynthesis;
    synthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 1; // other rates make some engines crackle
    const voices = synthesis.getVoices();
    // Prefer voices installed on the device: streamed (network) voices such as "Google US English" stutter and crackle.
    const english = voices.filter((voice) => voice.lang.startsWith("en"));
    const local = english.filter((voice) => voice.localService);
    const good = /natural|neural|samantha|zira|aria|jenny|ava|alex/i;
    utterance.voice = local.find((voice) => good.test(voice.name)) ?? local.find((voice) => /en-(us|in|gb)/i.test(voice.lang))
      ?? local[0] ?? english.find((voice) => good.test(voice.name)) ?? english[0] ?? null;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(guard);
      skipRef.current = undefined;
      cb.onInterviewerSpeaking(false);
      if (active.current) done();
    };
    skipRef.current = () => { synthesis.cancel(); finish(); };
    const guard = window.setTimeout(() => { setVoiceOk(false); finish(); }, Math.max(6000, text.length * 110));
    utterance.onend = () => window.setTimeout(finish, 150);
    utterance.onerror = () => finish();
    cb.onInterviewerSpeaking(true);
    try {
      synthesis.speak(utterance);
    } catch {
      setVoiceOk(false);
      finish();
    }
  }, []);

  // After the question: 10 s to think, then 60 s to answer. "Done answering" ends it early.
  const listen = useCallback(() => {
    setAwaiting(true);
    let thinking = true;
    let left = THINK_SECONDS;
    setPhase("think");
    setRemaining(left);
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      if (!active.current) return;
      left -= 1;
      if (left <= 0) {
        if (thinking) {
          thinking = false;
          left = ANSWER_SECONDS;
          setPhase("answer");
        } else {
          window.clearInterval(timer.current);
          next();
          return;
        }
      }
      setRemaining(left);
    }, 1000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ask = useCallback((text: string, isQuestion = true) => {
    const cb = callbacksRef.current!;
    setAwaiting(false);
    cb.onInterviewerText(text, isQuestion);
    speak(text, listen);
  }, [speak, listen]);

  /** Candidate finished (silence detected or "Done answering" pressed). */
  const next = useCallback(() => {
    if (!active.current) return;
    window.clearInterval(timer.current);
    const cb = callbacksRef.current!;
    setPhase("idle");
    cb.onAnswerEnd?.(true);
    indexRef.current += 1;
    setStep(indexRef.current);
    const ack = ACKS[indexRef.current % ACKS.length];
    const planned = cb.nextQuestion ? cb.nextQuestion() : undefined;
    const question = cb.nextQuestion ? planned : questionsRef.current[indexRef.current];
    if (question) {
      ask(cb.nextQuestion ? question : `${ack} ${question}`);
    } else {
      setAwaiting(false);
      cb.onInterviewerText("Thank you, that's the end of our interview. Your report is being prepared.", false);
      speak("Thank you, that's the end of our interview. Your report is being prepared.", () => cb.onEnd());
    }
  }, [ask, speak]);

  const begin = useCallback((role: string, questions: string[], callbacks: OfflineCallbacks, name?: string) => {
    callbacksRef.current = callbacks;
    questionsRef.current = questions;
    indexRef.current = 0;
    active.current = true;
    setStep(0);
    const hello = name ? `Hi ${name}, nice to meet you.` : "Hi there.";
    ask(`${hello} I'm Maya, and I'll be your interviewer today for the ${role} role. ${callbacks.nextQuestion ? "" : "Let's begin. "}${questions[0]}`);
  }, [ask]);

  return { begin, next, stop, step, awaiting, phase, remaining, voiceOk, skip: () => skipRef.current?.() };
}
