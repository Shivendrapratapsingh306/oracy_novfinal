import { useCallback, useEffect, useRef, useState } from "react";
import { startInterviewVision, type VisionController, type VisionReading } from "./interviewVision";

/** Camera preview + on-device vision worker. Starts before the interview so the camera check can run. */
export function useCamera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream>();
  const visionRef = useRef<VisionController>();
  const elapsedRef = useRef<() => number>(() => 0);
  const [cameraOn, setCameraOn] = useState(false);
  const [trackingReady, setTrackingReady] = useState(false);
  const [vision, setVision] = useState<VisionReading>();
  const [issue, setIssue] = useState("");
  const [starting, setStarting] = useState(false);

  const stop = useCallback(() => {
    visionRef.current?.stop();
    visionRef.current = undefined;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = undefined;
    setCameraOn(false);
    setTrackingReady(false);
    setVision(undefined);
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(async () => {
    if (streamRef.current || starting) return;
    setStarting(true);
    setIssue("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot open the camera. Use Chrome or Edge on localhost or HTTPS.");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 }, facingMode: "user" },
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("Camera preview is not ready.");
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      setCameraOn(true);
      const track = stream.getVideoTracks()[0];
      track.addEventListener("ended", () => {
        visionRef.current?.stop();
        visionRef.current = undefined;
        setCameraOn(false);
        setVision(undefined);
        setIssue("Camera disconnected. Audio analysis keeps running.");
      });
      visionRef.current = startInterviewVision(
        video, () => elapsedRef.current(), () => track.enabled, setVision,
        () => { setVision(undefined); setTrackingReady(false); setIssue("Face and body tracking is unavailable on this device. Audio analysis still works."); },
        () => setTrackingReady(true),
      );
    } catch (reason) {
      setIssue(reason instanceof DOMException && reason.name === "NotAllowedError"
        ? "Camera access was blocked. Allow the camera in your browser's address bar, then try again."
        : reason instanceof Error ? reason.message : "The camera could not start.");
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = undefined;
    } finally {
      setStarting(false);
    }
  }, [starting]);

  const toggle = useCallback(() => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || track.readyState === "ended") {
      void start();
      return;
    }
    track.enabled = !track.enabled;
    setCameraOn(track.enabled);
    if (!track.enabled) setVision(undefined);
  }, [start]);

  const setClock = useCallback((elapsed: () => number) => { elapsedRef.current = elapsed; }, []);

  return { videoRef, cameraOn, trackingReady, vision, issue, starting, start, stop, toggle, setClock, controller: visionRef };
}

export type CameraHandle = ReturnType<typeof useCamera>;
