"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { lightweightMode, whenIdle } from "@/lib/perf";

const VoiceOrb = dynamic(() => import("./VoiceOrb"), { ssr: false });

/**
 * CSS sphere, always rendered underneath: shown while the 3D orb loads and as the fallback when WebGL is off,
 * blocked or lost (e.g. after a GPU crash). It floats and its highlight drifts, so it never looks frozen.
 */
function Poster() {
  return (
    <div className="poster-orb absolute inset-[8%] rounded-full" aria-hidden="true"
      style={{ background: "radial-gradient(circle at 34% 28%, #e9eef5 0%, #a8b8cb 24%, #617891 54%, #3a4d6c 82%, #25344f 100%)", boxShadow: "0 50px 90px -40px rgba(37, 52, 79, 0.4), inset -18px -26px 60px rgba(15, 24, 40, 0.35)" }}>
      <span className="poster-orb-glint absolute left-[18%] top-[12%] h-[34%] w-[34%] rounded-full bg-white/50 blur-2xl" />
      <span className="absolute inset-0 rounded-full bg-[conic-gradient(from_200deg,transparent,rgba(213,184,147,0.18),transparent_40%)] mix-blend-soft-light" />
    </div>
  );
}

/** Pages whose intro has already played in this tab (a full reload plays it again). */
const played = new Set<string>();

/** Small seeded random generator so the crack pattern is the same shape every time. */
function rng(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
}

interface Crack { d: string; w: number; delay: number }

/** Jagged, branching fractures flattened onto the floor (a wide, shallow ellipse), thick at the impact and thin at the tips. */
function makeCracks(): { cracks: Crack[]; spots: { x: number; y: number }[] } {
  const rand = rng(7);
  const cracks: Crack[] = [];
  const spots: { x: number; y: number }[] = [];
  const walk = (x: number, y: number, angle: number, length: number, width: number, delay: number, depth: number) => {
    let d = `M${x.toFixed(1)} ${y.toFixed(1)}`;
    const steps = 6 + Math.floor(rand() * 4);
    for (let i = 1; i <= steps; i++) {
      angle += (rand() - 0.5) * 0.9;
      const seg = (length / steps) * (0.6 + rand() * 0.8);
      x += Math.cos(angle) * seg;
      y += Math.sin(angle) * seg * 0.3 + (rand() - 0.5) * 2;
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
      if (i % 2 === 0) spots.push({ x, y });
      if (depth < 2 && i > 1 && i < steps && rand() < 0.38) walk(x, y, angle + (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.6), length * (0.25 + rand() * 0.2), width * 0.55, delay + i * 14, depth + 1);
    }
    cracks.push({ d, w: width, delay });
  };
  const main = 9;
  for (let i = 0; i < main; i++) walk(150, 40, (i / main) * Math.PI * 2 + (rand() - 0.5) * 0.5, 60 + rand() * 55, 1.5 - rand() * 0.4, i * 12, 0);
  return { cracks, spots };
}

/** The floor breaking: shock rings, cracks that spread outward, smoke rising out of them, and flying debris. Plays once when the ball lands. */
function ImpactFx() {
  const { cracks, spots } = useMemo(makeCracks, []);
  const smoke = useMemo(() => {
    const rand = rng(11);
    return Array.from({ length: 22 }, (_, i) => {
      const spot = spots[Math.floor(rand() * spots.length)] ?? { x: 150, y: 40 };
      return { left: (spot.x / 300) * 100, top: (spot.y / 80) * 100, size: 80 + rand() * 110, delay: Math.round(i * 90 + rand() * 120), dur: 2200 + rand() * 1600, drift: (rand() - 0.5) * 90, rise: 90 + rand() * 170 };
    });
  }, [spots]);
  const debris = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.2;
    return { dx: Math.cos(a) * (70 + (i % 4) * 28), dy: -(40 + (i % 5) * 26), rot: (i % 2 ? 1 : -1) * (120 + i * 25), size: 3 + (i % 3) * 3, delay: (i % 4) * 20 };
  }), []);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[7%] h-[14%]" aria-hidden="true">
      <div className="orb-ring absolute left-1/2 top-1/2 h-[90%] w-[60%] rounded-[50%] border-[3px] border-cobalt/50" />
      <div className="orb-ring absolute left-1/2 top-1/2 h-[90%] w-[60%] rounded-[50%] border-2 border-cobalt/30" style={{ animationDelay: "120ms" }} />
      <svg viewBox="0 0 300 80" className="orb-cracks absolute left-1/2 top-1/2 w-[96%] -translate-x-1/2 -translate-y-1/2 overflow-visible" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {cracks.map((c, i) => <path key={`g${i}`} d={c.d} pathLength={1} className="orb-crack" stroke="rgb(var(--c-ink))" strokeOpacity="0.12" strokeWidth={c.w * 3} style={{ animationDelay: `${c.delay}ms` }} />)}
        {cracks.map((c, i) => <path key={`d${i}`} d={c.d} pathLength={1} className="orb-crack" stroke="rgb(var(--c-ink))" strokeOpacity="0.72" strokeWidth={c.w} style={{ animationDelay: `${c.delay}ms` }} />)}
        {cracks.map((c, i) => <path key={`h${i}`} d={c.d} pathLength={1} className="orb-crack" stroke="#fff" strokeOpacity="0.45" strokeWidth={c.w * 0.35} transform="translate(0.8 1.2)" style={{ animationDelay: `${c.delay + 20}ms` }} />)}
      </svg>
      {smoke.map((m, i) => (
        <span key={i} className="orb-smoke absolute rounded-full blur-lg"
          style={{ left: `${m.left}%`, top: `${m.top}%`, width: m.size, height: m.size, animationDelay: `${m.delay}ms`, animationDuration: `${m.dur}ms`,
            background: "radial-gradient(circle, rgb(var(--c-ink) / 0.4) 0%, rgb(var(--c-ink) / 0.18) 45%, transparent 70%)",
            ["--dx" as string]: `${m.drift}px`, ["--rise" as string]: `${m.rise}px` }} />
      ))}
      {debris.map((d, i) => (
        <span key={i} className="orb-debris absolute left-1/2 top-1/2 rounded-[2px] bg-ink/70"
          style={{ width: d.size, height: d.size * 0.7, animationDelay: `${d.delay}ms`, ["--dx" as string]: `${d.dx}px`, ["--dy" as string]: `${d.dy}px`, ["--rot" as string]: `${d.rot}deg` }} />
      ))}
    </div>
  );
}

const FEATURES = [
  { name: "Webcam interview", x: -0.78, y: -0.1 },
  { name: "Holistic analysis", x: 0, y: 0.42 },
  { name: "Resume analysis", x: 0.78, y: -0.1 },
];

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
  const [split, setSplit] = useState(false);
  const splitBusy = useRef(false);
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const timers = useRef<number[]>([]);

  /** Divide into three feature orbs, show them for 3 seconds, then join back into one. */
  const showFeatures = () => {
    if (splitBusy.current) return;
    splitBusy.current = true;
    setSplit(true);
    timers.current.push(window.setTimeout(() => setSplit(false), 3800), window.setTimeout(() => { splitBusy.current = false; }, 4800));
  };
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  useEffect(() => {
    // Phones and weak devices keep the static CSS sphere: the 3D bundle is never downloaded there.
    if (lightweightMode() || !webglOk()) return;
    if (!played.has(pathname)) { played.add(pathname); setIntro(true); setMasked(true); }
    // Let the headline and buttons paint first; the 3D bundle loads when the browser is idle.
    return whenIdle(() => setEnabled(true), 1200);
  }, [pathname]);

  // Safety net: if the 3D orb has not drawn 6 s after loading started, show the CSS sphere instead of an empty space.
  useEffect(() => {
    if (!enabled || ready) return;
    const id = window.setTimeout(() => { setEnabled(false); setIntro(false); setMasked(false); }, 6000);
    return () => window.clearTimeout(id);
  }, [enabled, ready]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={box} role="img" aria-label="An interactive 3D sphere. Drag it to turn it. Click or right-click it to split it into three feature orbs: webcam interview, holistic analysis and resume analysis" style={{ containerType: "inline-size" }}
      onPointerDown={(e) => { downAt.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => {
        const d = downAt.current;
        downAt.current = null;
        // A plain click (not a drag) on the ball splits it.
        if (d && enabled && ready && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6 && e.button === 0) showFeatures();
      }}
      onContextMenu={(e) => { if (enabled && ready) { e.preventDefault(); showFeatures(); } }}
      className={`relative mx-auto aspect-square w-full max-w-[560px] ${shake ? "orb-shake" : ""}`}>
      {intro && <Clouds fading={landed} />}
      <div className={`transition-opacity duration-700 ${split ? "opacity-30" : "opacity-100"}`}>
      {/* Ground shadow: a wide soft layer and a tight dark core under the ball. It shrinks and fades a little as the ball floats up. */}
      <div className={`absolute inset-x-[16%] bottom-[1%] h-[11%] rounded-[50%] bg-black/55 blur-2xl ${intro && !landed ? "orb-shadow-in" : "orb-shadow"}`} aria-hidden="true" />
      <div className={`absolute inset-x-[27%] bottom-[5%] h-[5%] rounded-[50%] bg-black/80 blur-lg ${intro && !landed ? "orb-shadow-in" : "orb-shadow"}`} aria-hidden="true" />
      </div>
      <div className={`absolute inset-0 transition-opacity duration-1000 ${ready || intro ? "opacity-0" : "opacity-100"}`}><Poster /></div>
      {landed && <ImpactFx />}
      {FEATURES.map((f, i) => (
        <span key={f.name} aria-hidden="true"
          className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-full border border-line bg-card/90 px-[2.2cqw] py-[0.9cqw] text-center font-medium leading-tight text-ink shadow-card backdrop-blur"
          style={{
            left: `${50 + (f.x / 1.233) * 50}%`, top: `${50 - ((f.y - 0.36 - 0.07) / 1.233) * 50}%`, maxWidth: "34%", fontSize: "clamp(8px, 2.5cqw, 14px)",
            opacity: split ? 1 : 0, transform: `translate(-50%, ${split ? 0 : -8}px)`, transition: `opacity 500ms ${split ? 450 + i * 120 : 0}ms, transform 500ms ${split ? 450 + i * 120 : 0}ms`,
          }}>
          {f.name}
        </span>
      ))}
      {enabled && (
        <div className={`absolute inset-0 transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`}
          style={masked ? { WebkitMaskImage: "linear-gradient(to bottom, transparent 2%, #000 14%)", maskImage: "linear-gradient(to bottom, transparent 2%, #000 14%)" } : undefined}>
          <VoiceOrb active={visible} onReady={() => setReady(true)} onLost={() => { setReady(false); setEnabled(false); setIntro(false); setMasked(false); }} intro={intro} split={split} onImpact={() => { setLanded(true); setShake(true); timers.current.push(window.setTimeout(showFeatures, 1500)); window.setTimeout(() => setMasked(false), 2200); window.setTimeout(() => setShake(false), 600); }} />
        </div>
      )}
    </div>
  );
}
