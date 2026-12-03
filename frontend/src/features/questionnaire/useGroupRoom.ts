import { useCallback, useEffect, useRef, useState } from "react";
import { siteConfig } from "@/lib/site";
import { getTurnServers } from "@/services/api";
import type { QuizQuestion } from "./questionBank";
import type { QuizStatus } from "./QuizRoom";

export interface Member { id: string; name: string; role: "host" | "guest" }
export interface Tiles { cam?: MediaStream; screen?: MediaStream }
export type RoomState = "idle" | "connecting" | "lobby" | "error" | "ended";

const turn = process.env.NEXT_PUBLIC_TURN_URL
  ? [{ urls: process.env.NEXT_PUBLIC_TURN_URL.split(",").map((u) => u.trim()), username: process.env.NEXT_PUBLIC_TURN_USER, credential: process.env.NEXT_PUBLIC_TURN_PASS }]
  : [];
let RTC: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, ...turn] };

type Signal = { sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit; meta?: { cam?: string; screen?: string }; request?: "screen"; screenOff?: boolean };

/** Group quiz room: WebSocket signalling plus one WebRTC connection between each guest and the host (video never passes the server). */
export function useGroupRoom(code: string, name: string, hostToken: string | null) {
  const [state, setState] = useState<RoomState>("idle");
  const [error, setError] = useState("");
  const [me, setMe] = useState<{ id: string; role: "host" | "guest" }>();
  const [mode, setMode] = useState<"proctor" | "participate">("proctor");
  const [count, setCount] = useState(10);
  const [maxGuests, setMaxGuests] = useState(5);
  const [members, setMembers] = useState<Member[]>([]);
  const [statuses, setStatuses] = useState<Record<string, QuizStatus>>({});
  const [tiles, setTiles] = useState<Record<string, Tiles>>({});
  const [quiz, setQuiz] = useState<QuizQuestion[] | null>(null);
  const [screenAsked, setScreenAsked] = useState(false);
  const [sharing, setSharing] = useState(false);

  const socket = useRef<WebSocket>();
  const local = useRef<MediaStream | null>(null);
  const screen = useRef<MediaStream | null>(null);
  const pcs = useRef<Record<string, RTCPeerConnection>>({});
  const metas = useRef<Record<string, { cam?: string; screen?: string }>>({});
  const chains = useRef<Record<string, Promise<void>>>({});
  const meRef = useRef<{ id: string; role: "host" | "guest" }>();

  const send = useCallback((message: object) => { if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message)); }, []);
  const signal = useCallback((to: string, data: Signal) => send({ type: "signal", to, data }), [send]);

  const closePeer = useCallback((id: string) => {
    pcs.current[id]?.close();
    delete pcs.current[id];
    setTiles((value) => { const next = { ...value }; delete next[id]; return next; });
  }, []);

  // Guest: open a connection to the host and send camera + mic (and later the screen).
  const connectToHost = useCallback((hostId: string) => {
    if (pcs.current[hostId]) return;
    const pc = new RTCPeerConnection(RTC);
    pcs.current[hostId] = pc;
    pc.onicecandidate = (event) => { if (event.candidate) signal(hostId, { ice: event.candidate.toJSON() }); };
    pc.onnegotiationneeded = async () => {
      try {
        await pc.setLocalDescription(await pc.createOffer());
        signal(hostId, { sdp: pc.localDescription!.toJSON(), meta: { cam: local.current?.id, screen: screen.current?.id } });
      } catch { /* negotiation retried on the next change */ }
    };
    local.current?.getTracks().forEach((track) => pc.addTrack(track, local.current!));
    if (screen.current) screen.current.getTracks().forEach((track) => pc.addTrack(track, screen.current!));
  }, [signal]);

  // Host: answer a guest's offer and collect the incoming streams.
  const handleHostSignal = useCallback(async (from: string, data: Signal) => {
    let pc = pcs.current[from];
    if (!pc) {
      pc = new RTCPeerConnection(RTC);
      pcs.current[from] = pc;
      pc.onicecandidate = (event) => { if (event.candidate) signal(from, { ice: event.candidate.toJSON() }); };
      pc.ontrack = (event) => {
        const stream = event.streams[0];
        if (!stream) return;
        const isScreen = metas.current[from]?.screen === stream.id;
        setTiles((value) => ({ ...value, [from]: { ...value[from], [isScreen ? "screen" : "cam"]: stream } }));
        if (isScreen) {
          const clear = () => setTiles((value) => ({ ...value, [from]: { ...value[from], screen: undefined } }));
          stream.getVideoTracks()[0]?.addEventListener("ended", clear);
          stream.addEventListener("removetrack", clear);
        }
      };
    }
    if (data.meta) metas.current[from] = data.meta;
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      await pc.setLocalDescription(await pc.createAnswer());
      signal(from, { sdp: pc.localDescription!.toJSON() });
    }
    if (data.ice) await pc.addIceCandidate(data.ice).catch(() => undefined);
    if (data.screenOff) setTiles((value) => ({ ...value, [from]: { ...value[from], screen: undefined } }));
  }, [signal]);

  const handleGuestSignal = useCallback(async (from: string, data: Signal) => {
    if (data.request === "screen") { setScreenAsked(true); return; }
    const pc = pcs.current[from];
    if (!pc) return;
    if (data.sdp) await pc.setRemoteDescription(data.sdp);
    if (data.ice) await pc.addIceCandidate(data.ice).catch(() => undefined);
  }, []);

  /** Ask for the camera and microphone. Returns false if blocked. */
  const openMedia = useCallback(async (required: boolean) => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot open the camera. Use Chrome or Edge.");
      local.current = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: true });
      return true;
    } catch (reason) {
      if (required) setError(reason instanceof DOMException && reason.name === "NotAllowedError"
        ? "Camera and microphone access was blocked. Allow both in the address bar, then try again."
        : reason instanceof Error ? reason.message : "The camera could not start.");
      return false;
    }
  }, []);

  const connect = useCallback(async () => {
    setState("connecting");
    const extra = await getTurnServers();
    if (extra.length) RTC = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, ...turn, ...extra] };
    const base = siteConfig.apiBaseUrl.replace(/^http/, "ws");
    const ws = new WebSocket(`${base}/quiz/rooms/${encodeURIComponent(code)}/ws?name=${encodeURIComponent(name)}${hostToken ? `&token=${encodeURIComponent(hostToken)}` : ""}`);
    socket.current = ws;
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data as string);
      if (message.type === "welcome") {
        const self = { id: message.id as string, role: message.role as "host" | "guest" };
        meRef.current = self;
        setMe(self); setMode(message.mode); setCount(message.count); setMaxGuests(message.max_guests);
        setMembers(message.members);
        setState("lobby");
        const host = (message.members as Member[]).find((member) => member.role === "host");
        if (self.role === "guest" && host) connectToHost(host.id);
      } else if (message.type === "joined") {
        setMembers((list) => list.concat(message.member));
        if (meRef.current?.role === "guest" && message.member.role === "host") connectToHost(message.member.id);
      } else if (message.type === "left") {
        setMembers((list) => list.filter((member) => member.id !== message.id));
        closePeer(message.id);
      } else if (message.type === "signal") {
        const from = message.from as string;
        chains.current[from] = (chains.current[from] ?? Promise.resolve()).then(() =>
          (meRef.current?.role === "host" ? handleHostSignal(from, message.data) : handleGuestSignal(from, message.data)).catch(() => undefined));
      } else if (message.type === "start") {
        setQuiz(message.questions);
      } else if (message.type === "status") {
        setStatuses((value) => ({ ...value, [message.from]: message as QuizStatus }));
      } else if (message.type === "ended") {
        setState("ended");
        setError(message.reason ?? "The quiz session has ended.");
      } else if (message.type === "error") {
        setError(message.message);
        setState("error");
      }
    };
    ws.onclose = () => setState((value) => (value === "lobby" || value === "connecting" ? "ended" : value));
    ws.onerror = () => { setError("Could not reach the quiz server. Try again in a moment."); setState("error"); };
  }, [code, name, hostToken, connectToHost, closePeer, handleHostSignal, handleGuestSignal]);

  const startQuiz = useCallback((questions: QuizQuestion[]) => { setQuiz(questions); send({ type: "start", questions }); }, [send]);
  const requestScreen = useCallback((id: string) => signal(id, { request: "screen" }), [signal]);
  const sendStatus = useCallback((status: QuizStatus) => send({ type: "status", ...status }), [send]);
  const endRoom = useCallback(() => { send({ type: "end" }); }, [send]);

  /** Guest: share the screen after the person agrees in the browser's picker. */
  const shareScreen = useCallback(async () => {
    const host = members.find((member) => member.role === "host");
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screen.current = display;
      setSharing(true); setScreenAsked(false);
      display.getVideoTracks()[0].addEventListener("ended", () => {
        screen.current = null; setSharing(false);
        if (host) signal(host.id, { screenOff: true });
      });
      const pc = host ? pcs.current[host.id] : undefined;
      if (pc) {
        if (host) signal(host.id, { meta: { cam: local.current?.id, screen: display.id } });
        display.getTracks().forEach((track) => pc.addTrack(track, display));
      }
      return true;
    } catch {
      setScreenAsked(false);
      return false;
    }
  }, [members, signal]);

  useEffect(() => () => {
    socket.current?.close();
    Object.values(pcs.current).forEach((pc) => pc.close());
    local.current?.getTracks().forEach((track) => track.stop());
    screen.current?.getTracks().forEach((track) => track.stop());
  }, []);

  return {
    state, error, me, mode, count, maxGuests, members, statuses, tiles, quiz, screenAsked, sharing, localStream: local,
    openMedia, connect, startQuiz, requestScreen, sendStatus, shareScreen, endRoom, dismissScreenAsk: () => setScreenAsked(false),
  };
}
