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
}

const SPEECH_LEVEL = 0.02;
const END_OF_ANSWER_MS = 3200;
const MIN_ANSWER_MS = 2500;
const ACKS = ["Thank you.", "Got it, thanks.", "Okay, that's helpful.", "Thanks for sharing that.", "Understood."];
const FOLLOW_UPS = [
  "Could you give me a specific example, and what the result was?",
  "What exactly was your part in that, and how did it turn out?",
];

export function useOfflineInterviewer() {
  const [voiceOk, setVoiceOk] = useState(true);
  const [step, setStep] = useState(0);
  const [awaiting, setAwaiting] = useState(false);
  const timer = useRef<number>();
  const active = useRef(false);
  const callbacksRef = useRef<OfflineCallbacks>();
  const questionsRef = useRef<string[]>([]);
  const indexRef = useRef(0);
  const followUpAsked = useRef(false);
  const skipRef = useRef<() => void>();

  const stop = useCallback(() => {
    active.current = false;
    window.clearInterval(timer.current);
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
    utterance.rate = 0.97;
    const voices = synthesis.getVoices();
    utterance.voice = voices.find((voice) => /natural|neural|google us english|samantha|zira|aria/i.test(voice.name) && voice.lang.startsWith("en"))
      ?? voices.find((voice) => voice.lang.startsWith("en")) ?? null;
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

  const listen = useCallback(() => {
    const cb = callbacksRef.current!;
    setAwaiting(true);
    let spokeMs = 0;
    let silentSince = 0;
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      if (!active.current) return;
      const now = performance.now();
      if (cb.level() > SPEECH_LEVEL) {
        spokeMs += 100;
        silentSince = 0;
      } else {
        silentSince ||= now;
        if (spokeMs >= MIN_ANSWER_MS && now - silentSince > END_OF_ANSWER_MS) {
          window.clearInterval(timer.current);
          next();
        }
      }
    }, 100);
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
    const words = cb.answerWords();
    const followUp = !followUpAsked.current && words > 0 && words < 15;
    cb.onAnswerEnd?.(!followUp);
    if (followUp) {
      followUpAsked.current = true;
      ask(FOLLOW_UPS[indexRef.current % FOLLOW_UPS.length]);
      return;
    }
    followUpAsked.current = false;
    indexRef.current += 1;
    setStep(indexRef.current);
    const ack = ACKS[indexRef.current % ACKS.length];
    const question = questionsRef.current[indexRef.current];
    if (question) {
      ask(`${ack} ${question}`);
    } else {
      setAwaiting(false);
      cb.onInterviewerText("Thank you, that's the end of our interview. Your report is being prepared.", false);
      speak("Thank you, that's the end of our interview. Your report is being prepared.", () => cb.onEnd());
    }
  }, [ask, speak]);

  const begin = useCallback((role: string, questions: string[], callbacks: OfflineCallbacks) => {
    callbacksRef.current = callbacks;
    questionsRef.current = questions;
    indexRef.current = 0;
    followUpAsked.current = false;
    active.current = true;
    setStep(0);
    ask(`Hi, I'm Maya, and I'll be your interviewer today for the ${role} role. Let's begin. ${questions[0]}`);
  }, [ask]);

  return { begin, next, stop, step, awaiting, voiceOk, skip: () => skipRef.current?.() };
}
