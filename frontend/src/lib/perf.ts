/**
 * Small helpers that keep the decorative animations cheap.
 *  - lowPowerDevice(): weak CPU / little memory / data saver -> show a still background instead of animating.
 *  - isScrolling(): true for ~150 ms after the last scroll, so canvases skip frames while the page scrolls
 *    (the backgrounds are fixed, so nothing visible is lost and scrolling stays smooth).
 */
export function lowPowerDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4 || nav.connection?.saveData === true;
}

let lastScroll = 0;
let listening = false;
export function isScrolling(): boolean {
  if (!listening && typeof window !== "undefined") {
    listening = true;
    window.addEventListener("scroll", () => { lastScroll = performance.now(); }, { passive: true, capture: true });
    window.addEventListener("wheel", () => { lastScroll = performance.now(); }, { passive: true });
  }
  return performance.now() - lastScroll < 150;
}

/** Run after the browser is idle (or after `timeout` ms), so decorations never compete with the first render. */
export function whenIdle(run: () => void, timeout = 1500): () => void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(run, { timeout });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(run, 300);
  return () => window.clearTimeout(id);
}

/** Phones and tablets: small screen or touch-first. They get native scrolling, a still background and no 3D. */
export function phoneLike(): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth < 768 || window.matchMedia("(pointer: coarse)").matches;
}

/** Heavy effects (3D orb, particle network, inertial scroll) only on laptops/desktops with enough power. */
export function lightweightMode(): boolean {
  return phoneLike() || lowPowerDevice() || (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}
