"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

const VoiceOrb = dynamic(() => import("./VoiceOrb"), { ssr: false });

/** Static champagne sphere. Always rendered underneath, so it is also the fallback for no WebGL or reduced motion. */
function Poster() {
  return (
    <div className="absolute inset-[8%] rounded-full" aria-hidden="true"
      style={{ background: "radial-gradient(circle at 34% 28%, #eaf1ff 0%, #8fb0f6 24%, #4a73e6 54%, #1d3f9c 82%, #0f2260 100%)", boxShadow: "0 50px 90px -40px rgba(40, 95, 232, 0.4)" }} />
  );
}

/** Pages whose intro has already played in this tab (a full reload plays it again). */
const played = new Set<string>();

const CRACKS = [
  "M150 40 L120 36 L98 44 L70 38 L42 46 L12 42",
  "M150 40 L178 34 L204 42 L232 36 L262 44 L292 40",
  "M150 40 L140 54 L118 62 L104 74 L80 78",
  "M150 40 L164 56 L190 64 L206 76 L236 80",
  "M150 40 L148 24 L132 14 L120 4",
  "M150 40 L158 22 L176 12 L186 2",
  "M98 44 L90 56 L70 60", "M204 42 L214 54 L240 58",
];

/** The floor breaking: shock rings, cracks that draw outward, dust and flying debris. Plays once when the ball lands. */
function ImpactFx() {
  const debris = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.2;
    return { dx: Math.cos(a) * (70 + (i % 4) * 28), dy: -(40 + (i % 5) * 26), rot: (i % 2 ? 1 : -1) * (120 + i * 25), size: 4 + (i % 3) * 3, delay: (i % 4) * 20 };
  }), []);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[7%] h-[14%]" aria-hidden="true">
      <div className="orb-ring absolute left-1/2 top-1/2 h-[90%] w-[60%] rounded-[50%] border-[3px] border-cobalt/60" />
      <div className="orb-ring absolute left-1/2 top-1/2 h-[90%] w-[60%] rounded-[50%] border-2 border-cobalt/35" style={{ animationDelay: "120ms" }} />
      <svg viewBox="0 0 300 80" className="orb-cracks absolute left-1/2 top-1/2 w-[92%] -translate-x-1/2 -translate-y-1/2" fill="none" stroke="rgb(var(--c-ink))" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {CRACKS.map((d, i) => <path key={i} d={d} pathLength={1} className="orb-crack" style={{ animationDelay: `${i * 18}ms` }} />)}
      </svg>
      {[-1, 1].map((side) => <span key={side} className="orb-dust absolute top-1/2 h-10 w-24 rounded-full bg-ink/25 blur-xl" style={{ left: "50%", ["--dx" as string]: `${side * 190}px` }} />)}
      {debris.map((d, i) => (
        <span key={i} className="orb-debris absolute left-1/2 top-1/2 rounded-[2px] bg-ink/70"
          style={{ width: d.size, height: d.size * 0.7, animationDelay: `${d.delay}ms`, ["--dx" as string]: `${d.dx}px`, ["--dy" as string]: `${d.dy}px`, ["--rot" as string]: `${d.rot}deg` }} />
      ))}
    </div>
  );
}

function Clouds({ fading }: { fading: boolean }) {
  const puffs = [
    { l: "6%", w: "46%", d: 0 }, { l: "38%", w: "56%", d: 150 }, { l: "-8%", w: "40%", d: 300 }, { l: "52%", w: "48%", d: 80 },
  ];
  return (
    <div className={`pointer-events-none absolute inset-x-0 -top-2 h-[34%] transition-opacity duration-[1600ms] ${fading ? "opacity-0" : "opacity-100"}`} aria-hidden="true">
      {puffs.map((c, i) => (
        <span key={i} className="orb-cloud absolute rounded-full bg-card/90 blur-2xl" style={{ left: c.l, width: c.w, height: "58%", top: `${(i % 2) * 14}%`, animationDelay: `${c.d}ms` }} />
      ))}
    </div>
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
  const pathname = usePathname();
  const [intro, setIntro] = useState(false);
  const [landed, setLanded] = useState(false);
  const [shake, setShake] = useState(false);
  const [masked, setMasked] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !webglOk()) return;
    if (!played.has(pathname)) { played.add(pathname); setIntro(true); setMasked(true); }
    // Let the headline and buttons paint first; the 3D bundle loads right after.
    const id = window.setTimeout(() => setEnabled(true), 250);
    return () => window.clearTimeout(id);
  }, [pathname]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={box} role="img" aria-label="An interactive 3D sphere. Drag it to turn it; it also ripples as you move your pointer" className={`relative mx-auto aspect-square w-full max-w-[560px] ${shake ? "orb-shake" : ""}`}>
      {intro && <Clouds fading={landed} />}
      {/* Ground shadow: a wide soft layer and a tight dark core under the ball. It shrinks and fades a little as the ball floats up. */}
      <div className={`absolute inset-x-[16%] bottom-[1%] h-[11%] rounded-[50%] bg-black/55 blur-2xl ${intro && !landed ? "orb-shadow-in" : "orb-shadow"}`} aria-hidden="true" />
      <div className={`absolute inset-x-[27%] bottom-[5%] h-[5%] rounded-[50%] bg-black/80 blur-lg ${intro && !landed ? "orb-shadow-in" : "orb-shadow"}`} aria-hidden="true" />
      <div className={`absolute inset-0 transition-opacity duration-1000 ${ready || intro ? "opacity-0" : "opacity-100"}`}><Poster /></div>
      {landed && <ImpactFx />}
      {enabled && (
        <div className={`absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`}
          style={masked ? { WebkitMaskImage: "linear-gradient(to bottom, transparent 2%, #000 14%)", maskImage: "linear-gradient(to bottom, transparent 2%, #000 14%)" } : undefined}>
          <VoiceOrb active={visible} onReady={() => setReady(true)} intro={intro} onImpact={() => { setLanded(true); setShake(true); window.setTimeout(() => setMasked(false), 2200); window.setTimeout(() => setShake(false), 600); }} />
        </div>
      )}
    </div>
  );
}
