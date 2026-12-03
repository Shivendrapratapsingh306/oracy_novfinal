"use client";

import { useEffect, useRef } from "react";

interface Dot { x: number; y: number; vx: number; vy: number; r: number; ph: number }

/** Floating dots joined by thin lines (a "links" particle network). Dots near the pointer reach out to it. Light on CPU, paused when hidden, still for reduced motion. */
export function ParticleLinks() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dots: Dot[] = [], frame = 0, running = true;
    const pointer = { x: -9999, y: -9999 };
    const LINK = 150, GRAB = 180;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cap = w < 768 ? 80 : (navigator.hardwareConcurrency || 8) <= 4 ? 140 : 220; // lighter on phones and weak CPUs
      const count = Math.min(cap, Math.round((w * h) / 5200));
      dots = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 22, vy: (Math.random() - 0.5) * 22, r: 1.2 + Math.random() * 1.7, ph: Math.random() * 6.28,
      }));
    };

    let last = 0;
    const draw = (now = 0) => {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
      last = now;
      ctx.clearRect(0, 0, w, h);
      const dark = document.documentElement.dataset.theme === "dark";
      const rgb = dark ? "213,184,147" : "97,120,145";
      for (const d of dots) {
        if (!reduce) {
          // px per second, so speed is the same at any frame rate, plus a slow sideways sway for a floating feel
          d.x += (d.vx + Math.sin(now / 1800 + d.ph) * 6) * dt;
          d.y += (d.vy + Math.cos(now / 2300 + d.ph) * 6) * dt;
          if (d.x < -10) d.x = w + 10; else if (d.x > w + 10) d.x = -10;
          if (d.y < -10) d.y = h + 10; else if (d.y > h + 10) d.y = -10;
        }
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb},${dark ? 0.9 : 0.75})`;
        ctx.fill();
      }
      for (let i = 0; i < dots.length; i++) {
        for (let j = i + 1; j < dots.length; j++) {
          const dist = Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y);
          if (dist < LINK) {
            ctx.strokeStyle = `rgba(${rgb},${(1 - dist / LINK) * (dark ? 0.45 : 0.3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(dots[i].x, dots[i].y); ctx.lineTo(dots[j].x, dots[j].y); ctx.stroke();
          }
        }
        const dp = Math.hypot(dots[i].x - pointer.x, dots[i].y - pointer.y);
        if (dp < GRAB) {
          ctx.strokeStyle = `rgba(${rgb},${(1 - dp / GRAB) * 0.6})`;
          ctx.beginPath(); ctx.moveTo(dots[i].x, dots[i].y); ctx.lineTo(pointer.x, pointer.y); ctx.stroke();
        }
      }
    };

    const loop = (now: number) => {
      if (!running) return;
      draw(now);
      frame = requestAnimationFrame(loop);
    };
    const onMove = (e: PointerEvent) => { pointer.x = e.clientX; pointer.y = e.clientY; };
    const onLeave = () => { pointer.x = pointer.y = -9999; };
    const onVisibility = () => {
      cancelAnimationFrame(frame);
      running = !document.hidden && !reduce;
      last = 0;
      if (running) frame = requestAnimationFrame(loop);
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    const redraw = () => draw();
    if (reduce) { draw(); window.addEventListener("themechange", redraw); } else frame = requestAnimationFrame(loop);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("themechange", redraw);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-20 h-full w-full" />;
}
