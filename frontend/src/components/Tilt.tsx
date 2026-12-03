"use client";

import { useRef, type ReactNode } from "react";

/** Props that make an element tilt toward the pointer in 3D. Off for touch and reduced motion. */
export function useTilt<T extends HTMLElement>(strength = 1) {
  const ref = useRef<T>(null);
  const enabled = () => typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches;
  return {
    ref,
    onPointerMove: (e: React.PointerEvent<T>) => {
      const el = ref.current;
      if (!el || !enabled()) return;
      const box = el.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width - 0.5;
      const y = (e.clientY - box.top) / box.height - 0.5;
      el.style.transition = "transform 0.08s linear";
      el.style.transform = `perspective(900px) rotateX(${(-y * 6 * strength).toFixed(2)}deg) rotateY(${(x * 8 * strength).toFixed(2)}deg)`;
    },
    onPointerLeave: () => {
      const el = ref.current;
      if (!el) return;
      el.style.transition = "transform 0.5s cubic-bezier(0.2, 0.7, 0.2, 1)";
      el.style.transform = "perspective(900px) rotateX(0) rotateY(0)";
    },
  };
}

export function Tilt({ children, className = "" }: { children: ReactNode; className?: string }) {
  const tilt = useTilt<HTMLDivElement>();
  return <div className={className} {...tilt}>{children}</div>;
}
