"use client";

import { useEffect, useRef } from "react";

interface Dot { x: number; y: number; vx: number; vy: number; r: number; a: number; ph: number }

/** Soft glowing particles drifting on a slow flow field. Near the cursor they ease away and swirl, then settle back. No lines. Paused when hidden, still for reduced motion. */
export function ParticleLinks() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, dots: Dot[] = [], frame = 0, running = true, last = 0, sprite: HTMLCanvasElement | null = null, spriteDark: boolean | null = null;
    const pointer = { x: -9999, y: -9999, active: 0 };
    const REACH = 190;

    /** One pre-drawn soft glow, stamped for every particle (much cheaper than gradients per frame). */
    const makeSprite = (dark: boolean) => {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const g = c.getContext("2d")!;
      const rgb = dark ? "170,196,255" : "40,95,232";
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, `rgba(${rgb},${dark ? 0.95 : 0.8})`);
      grad.addColorStop(0.35, `rgba(${rgb},${dark ? 0.4 : 0.28})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      return c;
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.min(200, Math.round((w * h) / 7000));
      dots = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0,
        r: 5 + Math.random() * 13, a: 0.35 + Math.random() * 0.65, ph: Math.random() * 6.28,
      }));
    };

    const draw = (now = 0) => {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
      last = now;
      const dark = document.documentElement.dataset.theme === "dark";
      if (!sprite || spriteDark !== dark) { sprite = makeSprite(dark); spriteDark = dark; }
      const time = now / 1000;
      // The cursor's pull fades in and out instead of switching, so reactions never jerk.
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        if (!reduce) {
          // Slow, smooth flow: a wandering direction that depends on position and time.
          const ang = Math.sin(d.x * 0.0021 + time * 0.12 + d.ph) * 1.6 + Math.cos(d.y * 0.0027 - time * 0.1) * 1.6;
          const speed = 9 + d.r * 0.9;
          let tx = Math.cos(ang) * speed, ty = Math.sin(ang) * speed;
          const dx = d.x - pointer.x, dy = d.y - pointer.y, dist = Math.hypot(dx, dy);
          if (dist < REACH && dist > 0.1) {
            const f = 1 - dist / REACH;
            const push = f * f * 150;
            // away from the cursor, plus a little sideways swirl so the motion curves
            tx += (dx / dist) * push + (-dy / dist) * push * 0.45;
            ty += (dy / dist) * push + (dx / dist) * push * 0.45;
          }
          const ease = 1 - Math.exp(-dt * 2.4); // heavy smoothing = silky motion
          d.vx += (tx - d.vx) * ease;
          d.vy += (ty - d.vy) * ease;
          d.x += d.vx * dt; d.y += d.vy * dt;
          const m = d.r * 2;
          if (d.x < -m) d.x = w + m; else if (d.x > w + m) d.x = -m;
          if (d.y < -m) d.y = h + m; else if (d.y > h + m) d.y = -m;
        }
        ctx.globalAlpha = d.a * (0.75 + 0.25 * Math.sin(time * 0.8 + d.ph));
        ctx.drawImage(sprite, d.x - d.r, d.y - d.r, d.r * 2, d.r * 2);
      }
      ctx.globalAlpha = 1;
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
    const redraw = () => draw(0);

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    if (reduce) { draw(0); window.addEventListener("themechange", redraw); } else frame = requestAnimationFrame(loop);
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
