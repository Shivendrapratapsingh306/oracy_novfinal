"use client";

import { useRef, type ReactNode } from "react";

/** Cards tilt toward the pointer in 3D with a soft light sheen. Off for touch and reduced motion. */
export function Tilt({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const enabled = () => typeof window !== "undefined" && !window.matchMedia("(prefers-reduced-motion: reduce), (hover: none)").matches;
  return (
    <div
      ref={ref}
      className={className}
      style={{ transformStyle: "preserve-3d", transition: "transform 0.35s cubic-bezier(0.2, 0.7, 0.2, 1)" }}
      onPointerMove={(e) => {
        if (!enabled() || !ref.current) return;
        const box = ref.current.getBoundingClientRect();
        const x = (e.clientX - box.left) / box.width - 0.5;
        const y = (e.clientY - box.top) / box.height - 0.5;
        ref.current.style.transition = "transform 0.08s linear";
        ref.current.style.transform = `perspective(900px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 9).toFixed(2)}deg) translateZ(0)`;
      }}
      onPointerLeave={() => {
        if (!ref.current) return;
        ref.current.style.transition = "transform 0.5s cubic-bezier(0.2, 0.7, 0.2, 1)";
        ref.current.style.transform = "perspective(900px) rotateX(0) rotateY(0)";
      }}
    >
      {children}
    </div>
  );
}
