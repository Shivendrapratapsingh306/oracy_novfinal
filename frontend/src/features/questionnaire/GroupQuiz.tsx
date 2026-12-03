"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Badge, Card, Notice } from "@/components/dashboard/ui";
import { getQuizRoom } from "@/services/api";
import { generateQuiz } from "./questionBank";
import { QuizRoom } from "./QuizRoom";
import { suspendProctor } from "./useProctor";
import { useGroupRoom, type Member } from "./useGroupRoom";

function VideoTile({ stream, muted = true, label, className = "" }: { stream?: MediaStream; muted?: boolean; label: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current && stream) { ref.current.srcObject = stream; void ref.current.play().catch(() => undefined); } }, [stream]);
  return (
    <div className={`relative overflow-hidden rounded-xl border border-line bg-ink ${className}`}>
      {stream ? <video ref={ref} className="aspect-video w-full object-cover" autoPlay playsInline muted={muted} aria-label={label} />
        : <div className="grid aspect-video place-items-center text-xs text-white/70">Connecting…</div>}
      <span className="absolute bottom-1 left-2 rounded bg-ink/70 px-1.5 py-0.5 text-[11px] text-white">{label}</span>
    </div>
  );
}

export function GroupQuiz({ code, hostName }: { code: string; hostName?: string }) {
  const [hostToken, setHostToken] = useState<string | null>(null);
  const [name, setName] = useState(hostName ?? "");
  const [info, setInfo] = useState<{ mode: string; host_name: string; full: boolean; started: boolean } | null>(null);
  const [infoError, setInfoError] = useState("");
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState<Record<string, boolean>>({});
  const [focus, setFocus] = useState<string>("");

  useEffect(() => {
    setHostToken(sessionStorage.getItem(`oracy.quizhost.${code}`));
    getQuizRoom(code).then(setInfo).catch((reason: Error) => setInfoError(reason.message));
  }, [code]);

  const isHost = Boolean(hostToken);
  const room = useGroupRoom(code, name.trim() || (isHost ? "Host" : "Guest"), hostToken);
  const joined = room.state === "lobby";
  const link = typeof window !== "undefined" ? `${window.location.origin}/quiz/${code}` : "";
  const takesQuiz = room.me?.role === "guest" || (room.me?.role === "host" && room.mode === "participate");
  const guests = room.members.filter((member) => member.role === "guest");

  async function enter() {
    const optional = isHost && info?.mode === "proctor"; // a proctor can watch without a camera
    const ok = await room.openMedia(!optional);
    if (ok || optional) room.connect();
  }

  function begin() {
    room.startQuiz(generateQuiz(room.count));
  }

  if (infoError) return <Shell><Notice tone="bad">{infoError}</Notice><div className="mt-4"><Link className="underline" href="/">Back to home</Link></div></Shell>;
  if (room.state === "ended") return <Shell><Notice tone="info">{room.error || "The quiz session has ended."}</Notice><div className="mt-4"><Link className="underline" href="/dashboard/questionnaire">Back to questionnaire</Link></div></Shell>;

  // 1. Before joining: name + permissions.
  if (!joined && room.state !== "connecting") {
    return (
      <Shell>
        <h1 className="font-display text-3xl">{isHost ? "Your group quiz room" : "Join the group quiz"}</h1>
        {info && <p className="mt-2 text-sm text-ink/70">Hosted by {info.host_name}. {info.full && !isHost ? "This room is full." : ""} {info.started && !isHost ? "The quiz has already started." : ""}</p>}
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink/80">
          <li>Camera and microphone stay on. The host can see and hear you; video goes directly between browsers.</li>
          <li>Your screen is shared only if you agree in your browser.</li>
          <li>Looking away even briefly, switching tabs, leaving full screen, a second person or a phone gives a warning. Three warnings end your quiz.</li>
        </ul>
        {!isHost && (
          <label className="mt-4 block text-sm">Your name
            <input className="mt-1 w-full rounded-xl border border-line bg-card px-3 py-2" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aman" />
          </label>
        )}
        {room.error && <div className="mt-4"><Notice tone="bad">{room.error}</Notice></div>}
        <div className="mt-5">
          <Button disabled={(!isHost && !name.trim()) || Boolean(info?.full && !isHost) || Boolean(info?.started && !isHost)} onClick={() => void enter()}>
            {isHost ? "Open the room" : "Allow camera, microphone and join"}
          </Button>
        </div>
      </Shell>
    );
  }
  if (room.state === "connecting") return <Shell><p>Connecting to the room…</p></Shell>;

  // 3. Quiz running.
  if (room.quiz && takesQuiz) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-6">
        {room.screenAsked && <ScreenAsk onShare={() => { suspendProctor(20000); void room.shareScreen(); }} onLater={room.dismissScreenAsk} />}
        <QuizRoom
          quiz={room.quiz} stream={room.localStream.current ?? undefined} strict startLabel="Start the quiz (full screen)"
          onStatus={room.sendStatus} onExit={() => { window.location.href = isHost ? "/dashboard/questionnaire" : "/"; }}
        />
      </div>
    );
  }

  // 2 & 4. Lobby and the proctor's monitor.
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      {room.screenAsked && <ScreenAsk onShare={() => { suspendProctor(20000); void room.shareScreen(); }} onLater={room.dismissScreenAsk} />}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl">Group quiz {code}</h1>
        <Badge tone="neutral">{guests.length}/{room.maxGuests} joined</Badge>
        <Badge tone={room.quiz ? "ok" : "warn"}>{room.quiz ? "Quiz running" : "Waiting to start"}</Badge>
      </div>

      {isHost && !room.quiz && (
        <Card className="p-5">
          <p className="text-sm text-ink/70">Send this link to up to {room.maxGuests} people:</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded-lg bg-surface px-3 py-2 text-sm">{link}</code>
            <Button variant="outline" onClick={() => { void navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? "Copied" : "Copy link"}</Button>
          </div>
          <p className="mt-3 text-sm text-ink/70">
            Mode: {room.mode === "proctor" ? "you proctor (watch everyone)" : "you also take the quiz"} · {room.count} questions
          </p>
          <div className="mt-4"><Button disabled={guests.length === 0 && room.mode === "proctor"} onClick={begin}>Start the quiz for everyone</Button></div>
        </Card>
      )}

      {!isHost && !room.quiz && (
        <Card className="p-5">
          <p className="text-sm">Waiting for the host to start. Keep this tab open and your face in view.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button variant="outline" disabled={room.sharing} onClick={() => { suspendProctor(20000); void room.shareScreen(); }}>{room.sharing ? "Sharing your screen" : "Share my screen (optional)"}</Button>
          </div>
          <div className="mt-4 max-w-xs"><VideoTile stream={room.localStream.current ?? undefined} label="You" /></div>
        </Card>
      )}

      {isHost && (
        <section aria-label="Participants" className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {guests.length === 0 && <p className="text-sm text-mute">No one has joined yet.</p>}
          {guests.map((guest) => (
            <ParticipantCard
              key={guest.id} guest={guest} tiles={room.tiles[guest.id]} status={room.statuses[guest.id]} total={room.quiz?.length}
              muted={muted[guest.id] ?? false} onMute={() => setMuted((value) => ({ ...value, [guest.id]: !(value[guest.id] ?? false) }))}
              onAsk={() => room.requestScreen(guest.id)} onFocus={() => setFocus(focus === guest.id ? "" : guest.id)} focused={focus === guest.id}
            />
          ))}
        </section>
      )}
      {isHost && room.quiz && <div><Button variant="outline" onClick={room.endRoom}>End session for everyone</Button></div>}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main id="main" className="mx-auto max-w-xl px-5 py-16"><Card className="p-6">{children}</Card></main>;
}

function ScreenAsk({ onShare, onLater }: { onShare: () => void; onLater: () => void }) {
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cobalt/40 bg-cobalt/10 px-4 py-3 text-sm">
      <span>The proctor asks you to share your screen. Choose “Entire screen” in the browser box.</span>
      <span className="flex gap-2"><Button onClick={onShare}>Share screen</Button><Button variant="ghost" onClick={onLater}>Not now</Button></span>
    </div>
  );
}

function ParticipantCard({ guest, tiles, status, total, muted, onMute, onAsk, onFocus, focused }: {
  guest: Member; tiles?: { cam?: MediaStream; screen?: MediaStream }; status?: { warnings: number; answered: number; finished: boolean; score: number; terminated: boolean; reason?: string };
  total?: number; muted: boolean; onMute: () => void; onAsk: () => void; onFocus: () => void; focused: boolean;
}) {
  return (
    <Card className={`p-3 ${focused ? "md:col-span-2 lg:col-span-3" : ""}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <strong className="text-sm">{guest.name}</strong>
        {status && <Badge tone={status.terminated ? "bad" : status.warnings ? "warn" : "ok"}>Warnings {status.warnings}/3</Badge>}
        {status && total ? <Badge tone="neutral">{status.answered}/{total} answered</Badge> : null}
        {status?.finished && <Badge tone={status.terminated ? "bad" : "ok"}>{status.terminated ? "Terminated" : `Done · ${status.score}/${total}`}</Badge>}
      </div>
      <div className={`grid gap-2 ${tiles?.screen ? "grid-cols-2" : "grid-cols-1"}`}>
        <VideoTile stream={tiles?.cam} muted={muted} label={`${guest.name} (camera)`} />
        {tiles?.screen && <VideoTile stream={tiles.screen} label={`${guest.name} (screen)`} />}
      </div>
      {status?.reason && status.warnings > 0 && <p className="mt-2 text-xs text-warn">Last warning: {status.reason}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="outline" onClick={onMute}>{muted ? "Unmute audio" : "Mute audio"}</Button>
        <Button variant="outline" onClick={onAsk}>{tiles?.screen ? "Screen is shared" : "Ask to share screen"}</Button>
        <Button variant="ghost" onClick={onFocus}>{focused ? "Smaller" : "Enlarge"}</Button>
      </div>
    </Card>
  );
}
