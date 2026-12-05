"use client";

import { useEffect, useState } from "react";

const ROLES = ["Software Developer", "Frontend Developer", "Data Scientist", "Java Developer", "DevOps Engineer", "Data Analyst", "Machine Learning Engineer", "Full Stack Developer"];

/** "Prepare for your <role> interview", the role changing every 2 s (static for reduced motion). */
export function RoleTicker() {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setI((v) => (v + 1) % ROLES.length), 2000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <p className="mt-5 flex flex-wrap items-center gap-x-2 text-base text-ink/70">
      Prepare for your
      <span className="relative inline-grid h-[1.6em] overflow-hidden align-bottom font-semibold text-cobalt" aria-live="off">
        {ROLES.map((role, k) => (
          <span key={role} className="[grid-area:1/1] transition-all duration-500 ease-out"
            style={{ transform: `translateY(${k === i ? 0 : k === (i + ROLES.length - 1) % ROLES.length ? -100 : 100}%)`, opacity: k === i ? 1 : 0 }}
            aria-hidden={k !== i}>
            {role}
          </span>
        ))}
      </span>
      interview.
    </p>
  );
}
