"use client";

import { useEffect, useRef } from "react";
import { isScrolling } from "@/lib/perf";

interface Dot { x: number; y: number; vx: number; vy: number; r: number; ph: number }

/** Floating dots joined by thin lines (a "links" particle network). Dots near the pointer reach out to it. Light on CPU, paused when hidden, still for reduced motion. */
export function ParticleLinks() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dpr = 1, dots: Dot[] = [], frame = 0, running = true;
    const pointer = { x: -9999, y: -9999 };
    const LINK = 150, GRAB = 180;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cap = w < 768 ? 45 : 120; // lighter on phones; links cost grows with the square of the dot count
      const count = Math.min(cap, Math.round((w * h) / 9000));
      dots = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        vx: (Math.random() - 0.5) * 22, vy: (Math.random() - 0.5) * 22, r: 1.2 + Math.random() * 1.7, ph: Math.random() * 6.28,
      }));
    };

    let last = 0;
    const draw = (now = 0) => {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
      last = now;
      // Clear the whole bitmap and set the scale every frame. After a GPU reset Chrome restores a 2D canvas with
      // its default (1x) transform: drawing then shrank into the top-left quarter and left smeared dots along its edges.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const dark = document.documentElement.dataset.theme === "dark";
      const rgb = dark ? "213,184,147" : "97,120,145";
      const dotAlpha = dark ? 0.9 : 0.75;
      const linkAlpha = dark ? 0.45 : 0.3;
      ctx.beginPath();
      for (const d of dots) {
        if (!reduce) {
          // px per second, so speed is the same at any frame rate, plus a slow sideways sway for a floating feel
          d.x += (d.vx + Math.sin(now / 1800 + d.ph) * 6) * dt;
          d.y += (d.vy + Math.cos(now / 2300 + d.ph) * 6) * dt;
          if (d.x < -10) d.x = w + 10; else if (d.x > w + 10) d.x = -10;
          if (d.y < -10) d.y = h + 10; else if (d.y > h + 10) d.y = -10;
        }
        ctx.moveTo(d.x + d.r, d.y);
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      }
      ctx.fillStyle = `rgba(${rgb},${dotAlpha})`;
      ctx.fill();

      // Links: squared distances (no sqrt for far pairs), grouped into 4 opacity buckets and stroked once per bucket.
      const BUCKETS = 4;
      const paths = Array.from({ length: BUCKETS }, () => new Path2D());
      const LINK2 = LINK * LINK, GRAB2 = GRAB * GRAB;
      for (let i = 0; i < dots.length; i++) {
        const a = dots[i];
        for (let j = i + 1; j < dots.length; j++) {
          const b = dots[j];
          const dx = a.x - b.x;
          if (dx > LINK || dx < -LINK) continue;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= LINK2) continue;
          const k = Math.min(BUCKETS - 1, Math.floor((Math.sqrt(d2) / LINK) * BUCKETS));
          paths[k].moveTo(a.x, a.y); paths[k].lineTo(b.x, b.y);
        }
      }
      ctx.lineWidth = 1;
      for (let k = 0; k < BUCKETS; k++) {
        ctx.strokeStyle = `rgba(${rgb},${(1 - (k + 0.5) / BUCKETS) * linkAlpha})`;
        ctx.stroke(paths[k]);
      }
      const grab = new Path2D();
      for (const d of dots) {
        const dx = d.x - pointer.x, dy = d.y - pointer.y;
        if (dx * dx + dy * dy < GRAB2) { grab.moveTo(d.x, d.y); grab.lineTo(pointer.x, pointer.y); }
      }
      ctx.strokeStyle = `rgba(${rgb},0.3)`;
      ctx.stroke(grab);
    };

    let lastFrame = 0;
    const loop = (now: number) => {
      if (!running) return;
      frame = requestAnimationFrame(loop);
      if (now - lastFrame < 33 || isScrolling()) return; // ~30 fps is smooth for slow drift; skip while scrolling
      lastFrame = now;
      draw(now);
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
    // Chrome can drop and restore a canvas after a GPU reset: rebuild its size and dots when that happens.
    canvas.addEventListener("contextrestored", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    const redraw = () => draw();
    if (reduce) { draw(); window.addEventListener("themechange", redraw); } else frame = requestAnimationFrame(loop);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("contextrestored", resize);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("themechange", redraw);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-20 h-full w-full" />;
}
