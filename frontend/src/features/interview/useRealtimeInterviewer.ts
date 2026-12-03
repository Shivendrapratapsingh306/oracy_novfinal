import { useCallback, useEffect, useRef, useState } from "react";
import { authFetch } from "@/services/auth";

/**
 * Real-time spoken interviewer over WebRTC (OpenAI Realtime API). The backend mints a short-lived key;
 * the browser streams the microphone to the model and plays its voice. Server-side voice activity
 * detection handles turn-taking and lets the candidate interrupt.
 */
export interface RealtimeCallbacks {
  onInterviewerSpeaking: (speaking: boolean) => void;
  onCandidateSpeaking: (speaking: boolean) => void;
  onInterviewerText: (text: string, final: boolean) => void;
  onCandidateText: (text: string) => void;
  onEnd: () => void;
  onDrop: (message: string) => void;
}

const CALLS_URL = "https://api.openai.com/v1/realtime/calls";

export function useRealtimeInterviewer() {
  const pcRef = useRef<RTCPeerConnection>();
  const channelRef = useRef<RTCDataChannel>();
  const audioRef = useRef<HTMLAudioElement>();
  const levelTimer = useRef<number>();
  const contextRef = useRef<AudioContext>();
  const [status, setStatus] = useState<"off" | "connecting" | "live" | "unavailable">("off");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  const disconnect = useCallback(() => {
    window.clearInterval(levelTimer.current);
    channelRef.current?.close();
    pcRef.current?.getSenders().forEach((sender) => sender.track?.stop());
    pcRef.current?.close();
    pcRef.current = undefined;
    channelRef.current = undefined;
    if (audioRef.current) audioRef.current.srcObject = null;
    void contextRef.current?.close().catch(() => undefined);
    contextRef.current = undefined;
    setStatus((current) => (current === "unavailable" ? current : "off"));
  }, []);

  useEffect(() => disconnect, [disconnect]);

  /** Returns false (and stays "unavailable") when no AI key is configured or the call cannot be set up. */
  const connect = useCallback(async (sessionId: string, microphone: MediaStream, callbacks: RealtimeCallbacks) => {
    setStatus("connecting");
    try {
      const tokenResponse = await authFetch(`/interviews/${encodeURIComponent(sessionId)}/realtime-token`, { method: "POST" });
      const token = (await tokenResponse.json().catch(() => ({}))) as { available?: boolean; client_secret?: string; model?: string };
      if (!tokenResponse.ok || !token.available || !token.client_secret) {
        setStatus("unavailable");
        return false;
      }

      const pc = new RTCPeerConnection();
      pcRef.current = pc;
      const audio = audioRef.current ?? new Audio();
      audio.autoplay = true;
      audioRef.current = audio;

      let speaking = false;
      let eventSpeaking = false;
      let quietSince = 0;
      let candidateStoppedAt = 0;
      const setSpeaking = (next: boolean) => {
        if (next === speaking) return;
        speaking = next;
        if (next && candidateStoppedAt) {
          setLatencyMs(Math.round(performance.now() - candidateStoppedAt));
          candidateStoppedAt = 0;
        }
        callbacks.onInterviewerSpeaking(next);
      };

      pc.ontrack = ({ streams }) => {
        audio.srcObject = streams[0];
        void audio.play().catch(() => undefined);
        // Also watch the interviewer's audio level, so turn-taking works even if a playback event is missed.
        try {
          const context = new AudioContext();
          contextRef.current = context;
          const analyser = context.createAnalyser();
          analyser.fftSize = 512;
          context.createMediaStreamSource(streams[0]).connect(analyser);
          const data = new Float32Array(analyser.fftSize);
          levelTimer.current = window.setInterval(() => {
            analyser.getFloatTimeDomainData(data);
            const rms = Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);
            const now = performance.now();
            if (rms > 0.008) {
              quietSince = 0;
              setSpeaking(true);
            } else if (!eventSpeaking) {
              quietSince ||= now;
              if (now - quietSince > 700) setSpeaking(false);
            }
          }, 100);
        } catch {
          /* events alone still drive turn-taking */
        }
      };
      microphone.getAudioTracks().forEach((track) => pc.addTrack(track.clone(), microphone));

      const channel = pc.createDataChannel("oai-events");
      channelRef.current = channel;
      let interviewerText = "";
      let ending = false;
      const sendEvent = (event: object) => {
        if (channel.readyState === "open") channel.send(JSON.stringify(event));
      };
      channel.onopen = () => {
        setStatus("live");
        // The interviewer speaks first.
        sendEvent({ type: "response.create" });
      };
      channel.onmessage = ({ data }) => {
        let event: { type: string; [key: string]: unknown };
        try {
          event = JSON.parse(data);
        } catch {
          return;
        }
        switch (event.type) {
          case "output_audio_buffer.started":
            eventSpeaking = true;
            setSpeaking(true);
            break;
          case "output_audio_buffer.stopped":
          case "output_audio_buffer.cleared":
            eventSpeaking = false;
            setSpeaking(false);
            if (ending) callbacks.onEnd();
            break;
          case "input_audio_buffer.speech_started":
            callbacks.onCandidateSpeaking(true);
            break;
          case "input_audio_buffer.speech_stopped":
            candidateStoppedAt = performance.now();
            callbacks.onCandidateSpeaking(false);
            break;
          case "response.output_audio_transcript.delta":
            interviewerText += String(event.delta ?? "");
            callbacks.onInterviewerText(interviewerText, false);
            break;
          case "response.output_audio_transcript.done":
            callbacks.onInterviewerText(String(event.transcript ?? interviewerText), true);
            interviewerText = "";
            break;
          case "conversation.item.input_audio_transcription.completed":
            if (event.transcript) callbacks.onCandidateText(String(event.transcript));
            break;
          case "response.function_call_arguments.done":
            if (event.name === "end_interview") {
              ending = true;
              sendEvent({ type: "conversation.item.create", item: { type: "function_call_output", call_id: event.call_id, output: "{\"ok\":true}" } });
              // Give the goodbye a moment to finish playing.
              window.setTimeout(() => { if (!speaking) callbacks.onEnd(); }, 1500);
            }
            break;
          case "error":
            console.warn("Realtime interviewer error", event.error);
            break;
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          callbacks.onDrop("The AI interviewer connection dropped.");
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const answer = await fetch(CALLS_URL, {
        method: "POST",
        body: offer.sdp,
        headers: { Authorization: `Bearer ${token.client_secret}`, "Content-Type": "application/sdp" },
      });
      if (!answer.ok) throw new Error(`Realtime call refused (${answer.status})`);
      await pc.setRemoteDescription({ type: "answer", sdp: await answer.text() });
      return true;
    } catch (reason) {
      console.warn("Realtime interviewer unavailable", reason);
      disconnect();
      setStatus("unavailable");
      return false;
    }
  }, [disconnect]);

  /** Mutes or unmutes the microphone track sent to the AI interviewer. */
  const setMicEnabled = useCallback((enabled: boolean) => {
    pcRef.current?.getSenders().forEach((sender) => { if (sender.track) sender.track.enabled = enabled; });
  }, []);

  return { status, latencyMs, connect, disconnect, setMicEnabled };
}
