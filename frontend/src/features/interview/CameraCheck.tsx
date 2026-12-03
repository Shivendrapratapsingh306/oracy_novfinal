"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import type { AttireResult } from "./interviewProtocol";
import type { CameraHandle } from "./useCamera";

function Step({ done, active, title, children }: { done: boolean; active?: boolean; title: string; children?: React.ReactNode }) {
  return (
    <li className={`rounded-xl border p-4 ${done ? "border-emerald-200 bg-emerald-50/60" : active ? "border-cobalt/40 bg-cobalt/5" : "border-line"}`}>
      <p className="flex items-center gap-2 font-medium text-ink">
        <span aria-hidden className={`grid h-6 w-6 place-items-center rounded-full text-xs ${done ? "bg-emerald-600 text-white" : "bg-line text-mute"}`}>{done ? "✓" : "•"}</span>
        {title}
      </p>
      {children && <div className="mt-2 pl-8 text-sm text-ink/75">{children}</div>}
    </li>
  );
}

export function Swatches({ title, items }: { title: string; items: { name: string; hex: string }[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-3">
      <p className="text-xs font-medium uppercase tracking-wide text-mute">{title}</p>
      <ul className="mt-1.5 flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.name} className="flex items-center gap-2 rounded-full border border-line bg-card py-1 pl-1 pr-3 text-xs text-ink">
            <span className="h-5 w-5 rounded-full border border-black/10" style={{ background: item.hex }} aria-hidden />
            {item.name}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AttireTip({ result }: { result: AttireResult }) {
  const tone = result.verdict === "works" ? "text-emerald-700" : result.verdict === "could-improve" ? "text-amber-800" : "text-mute";
  return (
    <div>
      <p className={`font-medium ${tone}`}>
        {result.verdict === "works" ? "Your outfit works well on camera" : result.verdict === "could-improve" ? "Your outfit could work better" :
          result.verdict === "poor-lighting" ? "Lighting is too uneven to judge colours" : "Couldn't read your outfit"}
      </p>
      <p className="mt-1">{result.reason}</p>
      {result.lightingTip && <p className="mt-1">{result.lightingTip}</p>}
      {result.garments.length > 0 && (
        <p className="mt-2 flex items-center gap-2 text-xs text-mute">Detected on camera
          {result.garments.map((hex) => <span key={hex} className="h-4 w-4 rounded-full border border-black/10" style={{ background: hex }} aria-hidden />)}
        </p>
      )}
      <Swatches title={result.verdict === "works" ? "Other shirt colours that suit you" : "Shirt colours to try"} items={result.shirts} />
      <Swatches title="Blazer colours to try" items={result.blazers} />
      {result.shirts.length > 0 && <p className="mt-2 text-xs text-mute">A styling tip from on-device colour analysis. It never affects your score.</p>}
    </div>
  );
}

export function CameraCheck({ camera, attire, setAttire, calibrated, setCalibrated }: {
  camera: CameraHandle;
  attire?: AttireResult;
  setAttire: (result: AttireResult) => void;
  calibrated: boolean;
  setCalibrated: (ok: boolean) => void;
}) {
  const [busy, setBusy] = useState<"" | "calibrating" | "attire">("");
  const [calibrationNote, setCalibrationNote] = useState("");
  const vision = camera.vision;

  async function calibrate() {
    setBusy("calibrating");
    setCalibrationNote("");
    const ok = await camera.controller.current?.calibrate(4000) ?? false;
    setCalibrated(ok);
    setCalibrationNote(ok ? "Done. Eye contact is now measured against how you look at your camera." :
      "We couldn't see your eyes clearly. Face the camera in good light and try again (or skip).");
    setBusy("");
  }

  async function checkAttire() {
    setBusy("attire");
    const result = await camera.controller.current?.checkAttire();
    if (result) setAttire(result);
    setBusy("");
  }

  return (
    <ol className="space-y-3">
      <Step done={camera.cameraOn} active={!camera.cameraOn} title="Camera on">
        {!camera.cameraOn && <Button variant="outline" onClick={() => void camera.start()} disabled={camera.starting}>{camera.starting ? "Opening camera…" : "Turn on camera"}</Button>}
        {camera.issue && <p className="mt-2 text-red-700">{camera.issue}</p>}
      </Step>
      <Step done={camera.trackingReady && Boolean(vision?.face)} active={camera.cameraOn} title="Face and body tracking">
        {camera.cameraOn && !camera.trackingReady && "Loading tracking models (first time takes a few seconds)…"}
        {camera.trackingReady && !vision?.face && "Sit so your face and shoulders are in the frame."}
        {camera.trackingReady && vision?.face && `Tracking at ${vision.fps} fps. ${vision.shoulders === "out-of-frame" ? "Move back a little so both shoulders show." : "Shoulders visible."}`}
      </Step>
      <Step done={calibrated} active={camera.trackingReady} title="Look at the camera (4 seconds)">
        <p>Look straight into your camera lens, as if at the interviewer&apos;s eyes, and sit upright.</p>
        <Button className="mt-2" variant="outline" onClick={() => void calibrate()} disabled={!camera.trackingReady || busy !== ""}>
          {busy === "calibrating" ? "Hold still… looking at the camera" : calibrated ? "Calibrate again" : "Start calibration"}
        </Button>
        {calibrationNote && <p className="mt-2">{calibrationNote}</p>}
      </Step>
      <Step done={Boolean(attire && attire.verdict !== "no-person")} active={camera.trackingReady} title="Outfit colour tip (optional)">
        <p>Checks your top&apos;s colour against your skin tone on camera and suggests shirt and blazer colours. Runs only on your device; no photo is uploaded.</p>
        <Button className="mt-2" variant="outline" onClick={() => void checkAttire()} disabled={!camera.trackingReady || busy !== ""}>
          {busy === "attire" ? "Checking colours…" : attire ? "Check again" : "Check my outfit"}
        </Button>
        {attire && <div className="mt-3"><AttireTip result={attire} /></div>}
      </Step>
    </ol>
  );
}
