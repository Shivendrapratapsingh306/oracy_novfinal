"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Gently pulls its child toward the pointer (plain CSS transform, no animation library).
 * Does nothing on touch screens or when the user prefers reduced motion.
 */
export function Magnetic({ children, strength = 0.22 }: { children: ReactNode; strength?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(window.matchMedia("(pointer: fine)").matches && !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  const move = (x: number, y: number) => { if (ref.current) ref.current.style.transform = `translate3d(${x}px, ${y}px, 0)`; };
  return (
    <div
      ref={ref}
      style={{ display: "inline-block", transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)", willChange: on ? "transform" : undefined }}
      onPointerMove={on ? (e) => {
        const box = e.currentTarget.getBoundingClientRect();
        move((e.clientX - box.left - box.width / 2) * strength, (e.clientY - box.top - box.height / 2) * strength);
      } : undefined}
      onPointerLeave={on ? () => move(0, 0) : undefined}
    >
      {children}
    </div>
  );
}
