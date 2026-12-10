import { useCallback, useEffect, useRef, useState } from "react";
import { siteConfig } from "@/lib/site";
import { createInterviewSession, getInterview, type ResumeContext } from "@/services/api";
import { MAX_INTERVIEW_MS, type GrammarSuggestion, type InterviewMessage, type InterviewMetrics, type InterviewReport, type InterviewTone, type InterviewWord } from "./interviewProtocol";
import type { CameraHandle } from "./useCamera";

type State = "idle" | "starting" | "live" | "finishing" | "complete" | "error";
type AudioControl = { type: "question"; text: string; at_ms: number } | { type: "answer" | "pause_answer" } | { type: "transcript"; text: string; dur_ms: number };

/** Minimal shape of the browser's speech recognition (Chrome, Edge, Safari). */
interface Recognizer {
  continuous: boolean; interimResults: boolean; lang: string;
  start(): void; stop(): void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
}
function recognizerClass(): (new () => Recognizer) | undefined {
  const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export interface AnswerFeedback {
  metrics?: InterviewMetrics;
  tone?: InterviewTone;
  words: InterviewWord[];
  grammar: GrammarSuggestion[];
  fillers: number;
  crutches: number;
}

const EMPTY_ANSWER: AnswerFeedback = { words: [], grammar: [], fillers: 0, crutches: 0 };

interface Capture {
  socket?: WebSocket;
  audio?: AudioContext;
  microphone?: MediaStream;
  worklet?: AudioWorkletNode;
  analyser?: AnalyserNode;
  recognizer?: Recognizer;
  finishQueued?: boolean;
  startedAt: number;
  deadline?: ReturnType<typeof setTimeout>;
  disposed: boolean;
  finishing: boolean;
  recovering?: boolean;
  recover?: () => Promise<void>;
}

export function useInterviewSession(camera: CameraHandle) {
  const captureRef = useRef<Capture>();
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [micOn, setMicOn] = useState(true);
  const [microphone, setMicrophone] = useState<MediaStream>();
  const [answers, setAnswers] = useState<Record<number, AnswerFeedback>>({});
  const [latest, setLatest] = useState<InterviewMetrics>();
  const [words, setWords] = useState<InterviewWord[]>([]);
  const [report, setReport] = useState<InterviewReport>();
  const [speechIssue, setSpeechIssue] = useState("");
  const questionCount = useRef(0);
  const answerText = useRef("");
  const lastInterim = useRef("");
  const answering = useRef(false);
  const { controller, setClock } = camera;

  const dispose = useCallback((capture: Capture) => {
    if (capture.disposed) return;
    capture.disposed = true;
    clearTimeout(capture.deadline);
    controller.current?.setSink(null);
    if (capture.recognizer) { capture.recognizer.onend = null; try { capture.recognizer.stop(); } catch { /* already stopped */ } }
    capture.microphone?.getTracks().forEach((track) => track.stop());
    if (capture.audio && capture.audio.state !== "closed") void capture.audio.close().catch(() => undefined);
    if (capture.socket && capture.socket.readyState < WebSocket.CLOSING) capture.socket.close();
    setMicrophone(undefined);
  }, [controller]);

  useEffect(() => () => {
    if (captureRef.current) dispose(captureRef.current);
  }, [dispose]);

  const fail = useCallback((capture: Capture, message: string) => {
    if (capture.disposed) return;
    dispose(capture);
    setError(message);
    setState("error");
  }, [dispose]);

  const send = (capture: Capture, data: object) => {
    if (capture.socket?.readyState === WebSocket.OPEN) capture.socket.send(JSON.stringify(data));
  };

  const elapsed = useCallback(() => {
    const start = captureRef.current?.startedAt;
    return start ? Math.min(MAX_INTERVIEW_MS, Math.round(performance.now() - start)) : 0;
  }, []);

  /** Microphone loudness 0..1 (RMS), for turn detection in offline mode and the level meter. */
  const level = useCallback(() => {
    const analyser = captureRef.current?.analyser;
    if (!analyser) return 0;
    const data = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(data);
    return Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
  }, []);

  function control(event: AudioControl) {
    const capture = captureRef.current;
    if (capture && !capture.finishing && !capture.disposed) capture.worklet?.port.postMessage({ type: "control", event });
  }

  /** Marks a new interviewer question (also stops answer analysis until beginAnswer). */
  const question = useCallback((text: string) => {
    answering.current = false;
    questionCount.current += 1;
    control({ type: "question", text: text.slice(0, 600), at_ms: elapsed() });
  }, [elapsed]);
  const pauseAnswer = useCallback(() => { answering.current = false; control({ type: "pause_answer" }); }, []);
  const beginAnswer = useCallback(() => { answering.current = true; control({ type: "answer" }); }, []);
  const peekAnswerText = useCallback(() => `${answerText.current} ${lastInterim.current}`.replace(/\s+/g, " ").trim(), []);
  /** Everything the candidate said since the last call (browser speech, answer periods only). */
  const takeAnswerText = useCallback(() => {
    const text = `${answerText.current} ${lastInterim.current}`.replace(/\s+/g, " ").trim();
    answerText.current = "";
    lastInterim.current = "";
    return text;
  }, []);

  const finish = useCallback(() => {
    const capture = captureRef.current;
    if (!capture?.worklet || capture.finishing || capture.disposed || capture.finishQueued) return;
    if (capture.recognizer) {
      // Let the browser deliver its last phrase before the audio stream is closed.
      capture.finishQueued = true;
      const stopped = capture.recognizer;
      try { stopped.stop(); } catch { /* already stopped */ }
      capture.recognizer = undefined;
      stopped.onend = null;
      window.setTimeout(() => { capture.finishQueued = false; finish(); }, 1300);
      return;
    }
    capture.finishing = true;
    clearTimeout(capture.deadline);
    setState("finishing");
    capture.microphone?.getTracks().forEach((track) => { track.enabled = false; });
    capture.worklet.port.postMessage({ type: "finish" });
    // If the live connection does not deliver the report in time, fetch the saved one instead of waiting.
    capture.deadline = setTimeout(() => capture.recover?.(), 45_000);
  }, [fail]);

  async function start(role: string, aiCoaching: boolean, resume: ResumeContext | undefined, onReady: (id: string, mic: MediaStream) => void) {
    if (captureRef.current && !captureRef.current.disposed) return;
    const capture: Capture = { startedAt: 0, disposed: false, finishing: false };
    captureRef.current = capture;
    questionCount.current = 0;
    answerText.current = "";
    lastInterim.current = "";
    answering.current = false;
    setState("starting");
    setError("");
    setAnswers({});
    setReport(undefined);
    setWords([]);
    setLatest(undefined);
    setMicOn(true);

    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext) throw new Error("Microphone capture requires a supported browser on localhost or HTTPS.");
      const created = await createInterviewSession(role, aiCoaching, resume);
      if (capture.disposed) return;
      setSessionId(created.session_id);
      const audio = new AudioContext();
      capture.audio = audio;
      await audio.resume();
      await audio.audioWorklet.addModule("/interview-audio-worklet.js");
      const microphone = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      });
      if (capture.disposed) {
        microphone.getTracks().forEach((track) => track.stop());
        return;
      }
      capture.microphone = microphone;
      microphone.getAudioTracks()[0].addEventListener("ended", () => fail(capture, "The microphone disconnected. Start a new session to reconnect."));

      const base = siteConfig.interviewApiBaseUrl.replace(/\/$/, "");
      const endpoint = new URL(`${base}/interviews/live`, window.location.origin);
      endpoint.protocol = endpoint.protocol === "https:" ? "wss:" : "ws:";
      endpoint.searchParams.set("ticket", created.ws_ticket);
      const socket = new WebSocket(endpoint);
      capture.socket = socket;
      capture.deadline = setTimeout(() => fail(capture, "The interview analysis server did not answer. Check that the backend is running."), 10_000);
      socket.onopen = () => send(capture, { type: "start", role, ai_coaching: aiCoaching, answer_turns: true, asr: recognizerClass() ? "browser" : "server" });
      // The report is also saved on the server: if the connection drops or is slow after finishing, load it from there.
      capture.recover = async () => {
        if (capture.disposed || capture.recovering) return;
        capture.recovering = true;
        for (let attempt = 0; attempt < 6 && !capture.disposed; attempt++) {
          try {
            const saved = await getInterview<{ report?: InterviewReport | null }>(created.session_id);
            if (saved.report && !capture.disposed) {
              setReport(saved.report);
              dispose(capture);
              setState("complete");
              return;
            }
          } catch { /* try again */ }
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
        fail(capture, "The report could not be prepared. Please try a new interview.");
      };
      socket.onclose = () => {
        if (!capture.disposed && !capture.finishing) fail(capture, "The interview connection closed. Please sign in again and start a new interview.");
        else if (!capture.disposed && capture.finishing) void capture.recover?.();
      };
      socket.onmessage = ({ data }) => handleMessage(data);

      function handleMessage(data: string) {
        if (capture.disposed) return;
        const message = JSON.parse(data) as InterviewMessage;
        if (message.type === "error") fail(capture, message.message);
        if (message.type === "metrics") {
          setLatest(message);
          if (message.words.length) setWords((current) => current.concat(message.words));
          if (message.question_index !== null) {
            const index = message.question_index;
            setAnswers((previous) => {
              const answer = previous[index] ?? EMPTY_ANSWER;
              return { ...previous, [index]: {
                ...answer, metrics: message, words: answer.words.concat(message.words),
                grammar: answer.grammar.concat(message.grammar), fillers: answer.fillers + message.fillers,
                crutches: answer.crutches + (message.crutches?.length ?? 0),
              } };
            });
          }
        }
        if (message.type === "tone") setAnswers((previous) => ({ ...previous, [message.question_index]: {
          ...(previous[message.question_index] ?? EMPTY_ANSWER), tone: message,
        } }));
        if (message.type === "report") {
          setReport(message);
          dispose(capture);
          setState("complete");
        }
        if (message.type !== "ready" || capture.worklet) return;
        try {
          clearTimeout(capture.deadline);
          const worklet = new AudioWorkletNode(audio, "interview-audio", { channelCount: 1, channelCountMode: "explicit" });
          capture.worklet = worklet;
          worklet.onprocessorerror = () => fail(capture, "The microphone stream stopped unexpectedly.");
          worklet.port.onmessage = ({ data: packet }: MessageEvent<ArrayBuffer | AudioControl | "finished">) => {
            if (capture.disposed || socket.readyState !== WebSocket.OPEN) return;
            if (packet === "finished") {
              send(capture, { type: "finish" });
            } else if (socket.bufferedAmount > 256_000) {
              fail(capture, "The network could not keep up with the microphone stream.");
            } else if (packet instanceof ArrayBuffer) {
              socket.send(packet);
            } else {
              send(capture, packet);
            }
          };
          const source = audio.createMediaStreamSource(microphone);
          const analyser = audio.createAnalyser();
          analyser.fftSize = 1024;
          capture.analyser = analyser;
          source.connect(analyser);
          const silent = audio.createGain();
          silent.gain.value = 0;
          capture.startedAt = performance.now();
          setClock(elapsed);
          source.connect(worklet).connect(silent).connect(audio.destination);
          controller.current?.setSink((event) => send(capture, event));
          capture.deadline = setTimeout(finish, MAX_INTERVIEW_MS);
          setMicrophone(microphone);
          startRecognition(capture);
          setState("live");
          onReady(created.session_id, microphone);
        } catch {
          fail(capture, "The microphone stream could not start.");
        }
      }
    } catch (reason) {
      const message = reason instanceof DOMException && reason.name === "NotAllowedError"
        ? "Microphone access was denied. Allow access in your browser, then try again."
        : reason instanceof Error ? reason.message : "The microphone could not start.";
      fail(capture, message);
    }
  }

  /** Free, real-time speech-to-text from the browser. Each finished phrase is sent in order with the audio. */
  function startRecognition(capture: Capture) {
    const Ctor = recognizerClass();
    setSpeechIssue("");
    if (!Ctor) { setSpeechIssue("This browser has no speech recognition. Use Chrome or Edge for word-level feedback."); return; }
    const recognizer = new Ctor();
    recognizer.continuous = true;
    recognizer.interimResults = true;
    recognizer.lang = /^en/i.test(navigator.language) ? navigator.language : "en-US";
    let began = 0;
    recognizer.onresult = ({ resultIndex, results }) => {
      for (let i = resultIndex; i < results.length; i++) {
        if (!began) began = performance.now();
        if (!results[i].isFinal) { lastInterim.current = results[i][0].transcript.trim(); continue; }
        lastInterim.current = "";
        const text = results[i][0].transcript.trim().slice(0, 500);
        if (answering.current && text) answerText.current = `${answerText.current} ${text}`.trim();
        const duration = Math.min(30_000, Math.round(performance.now() - began));
        began = 0;
        if (text) control({ type: "transcript", text, dur_ms: duration });
      }
    };
    recognizer.onerror = ({ error }) => {
      if (error === "not-allowed" || error === "service-not-allowed") setSpeechIssue("Speech recognition was blocked. Allow the microphone for this site and start again.");
      else if (error === "network") setSpeechIssue("Speech recognition needs an internet connection.");
    };
    recognizer.onend = () => {
      if (capture.disposed || capture.finishing || capture.recognizer !== recognizer) return;
      try { recognizer.start(); } catch { /* restarts on the next end */ }
    };
    capture.recognizer = recognizer;
    try { recognizer.start(); } catch { setSpeechIssue("Speech recognition could not start."); }
  }

  function toggleMic() {
    const track = captureRef.current?.microphone?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMicOn(track.enabled);
  }

  function reset() {
    if (captureRef.current) dispose(captureRef.current);
    captureRef.current = undefined;
    setState("idle");
    setReport(undefined);
    setError("");
  }

  return { state, error, sessionId, micOn, microphone, answers, latest, words, report, speechIssue,
    start, elapsed, level, question, pauseAnswer, beginAnswer, takeAnswerText, peekAnswerText, finish, toggleMic, reset };
}

export type InterviewSessionHandle = ReturnType<typeof useInterviewSession>;
