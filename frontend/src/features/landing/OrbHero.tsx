"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const VoiceOrb = dynamic(() => import("./VoiceOrb"), { ssr: false });

/** Static champagne sphere. Always rendered underneath, so it is also the fallback for no WebGL or reduced motion. */
function Poster() {
  return (
    <div className="absolute inset-[8%] rounded-full" aria-hidden="true"
      style={{ background: "radial-gradient(circle at 34% 28%, #eaf1ff 0%, #8fb0f6 24%, #4a73e6 54%, #1d3f9c 82%, #0f2260 100%)", boxShadow: "0 50px 90px -40px rgba(40, 95, 232, 0.4)" }} />
  );
}

function webglOk() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { return false; }
}

export function OrbHero() {
  const box = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !webglOk()) return;
    // Let the headline and buttons paint first; the 3D bundle loads right after.
    const id = window.setTimeout(() => setEnabled(true), 250);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={box} role="img" aria-label="An interactive 3D sphere. Drag it to turn it; it also ripples as you move your pointer" className="relative mx-auto aspect-square w-full max-w-[560px]">
      {/* Ground shadow: a wide soft layer and a tight dark core under the ball. It shrinks and fades a little as the ball floats up. */}
      <div className="orb-shadow absolute inset-x-[16%] bottom-[1%] h-[11%] rounded-[50%] bg-black/55 blur-2xl" aria-hidden="true" />
      <div className="orb-shadow absolute inset-x-[27%] bottom-[5%] h-[5%] rounded-[50%] bg-black/80 blur-lg" aria-hidden="true" />
      <div className={`absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-0" : "opacity-100"}`}><Poster /></div>
      {enabled && (
        <div className={`absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`}>
          <VoiceOrb active={visible} onReady={() => setReady(true)} />
        </div>
      )}
    </div>
  );
}
