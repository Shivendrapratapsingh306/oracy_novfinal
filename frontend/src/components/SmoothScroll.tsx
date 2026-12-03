"use client";

import Lenis from "lenis";
import { useEffect } from "react";

/** Inertial, buttery page scrolling (skipped for reduced motion). Native scrolling and anchor links still work. */
export function SmoothScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 3), anchors: true });
    let frame = requestAnimationFrame(function raf(time) {
      lenis.raf(time);
      frame = requestAnimationFrame(raf);
    });
    return () => { cancelAnimationFrame(frame); lenis.destroy(); };
  }, []);
  return null;
}
