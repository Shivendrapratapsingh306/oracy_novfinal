"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { siteConfig } from "@/lib/site";

// Decorative layers load after the page is interactive so they never delay first paint.
const LiveBackground = dynamic(() => import("@/components/LiveBackground").then((m) => m.LiveBackground), { ssr: false });
const ParticleLinks = dynamic(() => import("@/components/ParticleLinks").then((m) => m.ParticleLinks), { ssr: false });
const SmoothScroll = dynamic(() => import("@/components/SmoothScroll").then((m) => m.SmoothScroll), { ssr: false });

export function BackgroundFx() {
  // Wake the free-tier API early so the first sign-in or resume upload does not wait for a cold start.
  useEffect(() => {
    fetch(`${siteConfig.apiBaseUrl}/health`, { cache: "no-store" }).catch(() => undefined);
  }, []);
  return (
    <>
      <LiveBackground />
      <ParticleLinks />
      <SmoothScroll />
    </>
  );
}
