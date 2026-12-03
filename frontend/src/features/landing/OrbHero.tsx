"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const VoiceOrb = dynamic(() => import("./VoiceOrb"), { ssr: false });

/** Static champagne sphere. Always rendered underneath, so it is also the fallback for no WebGL or reduced motion. */
function Poster() {
  return (
    <div className="absolute inset-[8%] rounded-full" aria-hidden="true"
      style={{ background: "radial-gradient(circle at 34% 28%, #fff4da 0%, #dcc49a 22%, #a98a52 52%, #3b2f1b 82%, #14110b 100%)", boxShadow: "0 50px 90px -40px rgb(var(--accent) / 0.45)" }} />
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
    <div ref={box} role="img" aria-label="An interactive golden sphere that ripples as you move your pointer" className="relative mx-auto aspect-square w-full max-w-[560px]">
      <div className="absolute inset-x-[18%] bottom-[2%] h-[7%] rounded-full bg-black/40 blur-2xl" aria-hidden="true" />
      <div className={`absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-0" : "opacity-100"}`}><Poster /></div>
      {enabled && (
        <div className={`absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`}>
          <VoiceOrb active={visible} onReady={() => setReady(true)} />
        </div>
      )}
    </div>
  );
}
