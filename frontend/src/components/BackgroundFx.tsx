"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { lightweightMode, onFrameRate, whenIdle } from "@/lib/perf";
import { siteConfig } from "@/lib/site";

// Decorative layers load after the page is interactive so they never delay first paint.
const LiveBackground = dynamic(() => import("@/components/LiveBackground").then((m) => m.LiveBackground), { ssr: false });
const ParticleLinks = dynamic(() => import("@/components/ParticleLinks").then((m) => m.ParticleLinks), { ssr: false });
const SmoothScroll = dynamic(() => import("@/components/SmoothScroll").then((m) => m.SmoothScroll), { ssr: false });

export function BackgroundFx() {
  const pathname = usePathname();
  // The live interview needs every bit of CPU for audio, camera analysis and speech, so the decorative layers stay off there.
  const quiet = (pathname?.startsWith("/interview") || pathname?.startsWith("/quiz") || pathname?.includes("/questionnaire")) ?? false;
  // Wake the free-tier API early so the first sign-in or resume upload does not wait for a cold start.
  useEffect(() => {
    fetch(`${siteConfig.apiBaseUrl}/health`, { cache: "no-store" }).catch(() => undefined);
  }, []);
  // Decorations start only after the page is idle. Phones, weak devices and reduced motion get a still background,
  // no particle network and native scrolling (fastest and kindest to the battery).
  const [ready, setReady] = useState(false);
  const [lowPower, setLowPower] = useState(false);
  useEffect(() => { setLowPower(lightweightMode()); return whenIdle(() => setReady(true)); }, []);
  // A laptop that cannot keep ~40 fps with the effects on switches to the light version automatically.
  useEffect(() => (ready && !lowPower ? onFrameRate((slow) => { if (slow) setLowPower(true); }) : undefined), [ready, lowPower]);
  if (quiet || !ready) return null;
  return (
    <>
      {/* key: switching to the still version mounts a fresh canvas. Reusing the old one handed back its lost
          WebGL context, which showed as a white page with a sad-face icon and broke the dark theme. */}
      <LiveBackground key={lowPower ? "still" : "live"} still={lowPower} />
      {!lowPower && <ParticleLinks />}
      {!lowPower && <SmoothScroll />}
    </>
  );
}
