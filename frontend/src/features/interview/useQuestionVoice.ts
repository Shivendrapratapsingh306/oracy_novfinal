import { useCallback, useEffect, useRef, useState } from "react";

type VoiceState = "idle" | "reading" | "answer" | "voice-unavailable";

interface Playback {
  resume: () => void;
  timer?: ReturnType<typeof setTimeout>;
}

export function useQuestionVoice() {
  const [state, setState] = useState<VoiceState>("idle");
  const playback = useRef<Playback>();

  const clearPlayback = useCallback(() => {
    if (!playback.current) return;
    clearTimeout(playback.current.timer);
    playback.current = undefined;
    window.speechSynthesis.cancel();
  }, []);

  const cancel = useCallback(() => {
    clearPlayback();
    setState("idle");
  }, [clearPlayback]);

  useEffect(() => clearPlayback, [clearPlayback]);

  function play(question: string, onAnswer: () => void) {
    clearPlayback();
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance !== "function") {
      setState("voice-unavailable");
      onAnswer();
      return;
    }

    const synthesis = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(question);
    utterance.lang = "en-US";
    utterance.rate = 0.95;
    utterance.voice = synthesis.getVoices().find((voice) => voice.localService && voice.lang.startsWith("en")) ?? null;

    const active: Playback = { resume: onAnswer };
    playback.current = active;
    setState("reading");
    const complete = (next: VoiceState) => {
      if (playback.current !== active) return;
      clearPlayback();
      setState(next);
      onAnswer();
    };
    const guard = (ms: number) => {
      clearTimeout(active.timer);
      active.timer = setTimeout(() => complete("voice-unavailable"), ms);
    };
    utterance.onstart = () => { if (playback.current === active) guard(Math.max(20_000, question.length * 125)); };
    utterance.onend = () => {
      if (playback.current !== active) return;
      clearTimeout(active.timer);
      active.timer = setTimeout(() => complete("answer"), 180);
    };
    utterance.onerror = () => complete("voice-unavailable");
    guard(5000);
    try {
      synthesis.speak(utterance);
    } catch {
      complete("voice-unavailable");
    }
  }

  function skip() {
    const active = playback.current;
    if (!active) return;
    clearPlayback();
    setState("answer");
    active.resume();
  }

  return { state, play, skip, cancel };
}
