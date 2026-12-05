"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Container, Eyebrow } from "@/components/Container";
import { Reveal, SplitText } from "@/components/Reveal";
import { TESTIMONIALS, type Testimonial } from "./testimonials";

const INTERVAL_MS = 6500;
const SWIPE_PX = 48;

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

/**
 * Real user testimonials carousel.
 * Cards share one grid cell (so the height never jumps) and are placed by an offset from the active card:
 * 0 = centre, ±1 = peeking neighbours, ±2 = hidden. With fewer than 5 testimonials the list is repeated, so the
 * card that wraps around always travels while hidden and the loop never jumps.
 */
export function Testimonials() {
  const items = useMemo(() => TESTIMONIALS.filter((t) => t.feedback.trim()), []);
  if (!items.length) return null; // nothing is shown until real feedback is added
  return <Carousel items={items} />;
}

function Carousel({ items }: { items: Testimonial[] }) {
  const n = items.length;
  const slides = useMemo(() => {
    if (n < 2) return items;
    const out: Testimonial[] = [];
    while (out.length < 5) out.push(...items);
    return out;
  }, [items, n]);
  const total = slides.length;

  const [active, setActive] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(true);
  const reduced = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLElement>(null);
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);

  const go = useCallback((step: number) => setActive((value) => (value + step + total) % total), [total]);
  const goTo = useCallback((logical: number) => {
    setActive((value) => {
      const current = value % n;
      let step = logical - current;
      if (step > n / 2) step -= n;
      if (step < -n / 2) step += n;
      return (value + step + total) % total;
    });
  }, [n, total]);

  // Autoplay only while the section is on screen, the tab is visible, nobody is hovering or focusing it,
  // and the visitor has not asked for reduced motion.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.25 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const paused = hovered || focused || !visible || reduced || n < 2;
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => { if (!document.hidden) go(1); }, INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [paused, active, go]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowRight") { event.preventDefault(); go(1); }
    if (event.key === "ArrowLeft") { event.preventDefault(); go(-1); }
  }

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType === "mouse") return;
    drag.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  }
  function onPointerUp(event: PointerEvent) {
    const start = drag.current;
    drag.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  }

  const logical = active % n;

  return (
    <section ref={sectionRef} aria-labelledby="testimonials-title" className="relative overflow-x-clip py-28 md:py-40">
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[520px] w-[820px] max-w-[120vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-cobalt/10 blur-3xl" />
      <Container>
        <Reveal><Eyebrow>Testimonials</Eyebrow></Reveal>
        <h2 id="testimonials-title" className="sr-only">What people say about ORACY</h2>
        <SplitText text="What people say after practising." accent="practising." className="mt-6 max-w-4xl font-display text-display" />

        <div
          role="region"
          aria-roledescription="carousel"
          aria-label="User testimonials"
          tabIndex={0}
          onKeyDown={onKeyDown}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setFocused(false); }}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { drag.current = null; }}
          className="mt-14 rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-cobalt/60 focus-visible:ring-offset-4 focus-visible:ring-offset-paper md:mt-20"
          style={{ touchAction: "pan-y" }}
        >
          <div className="relative mx-auto grid w-full md:w-[86%] lg:w-[74%]" aria-live={paused ? "polite" : "off"}>
            {slides.map((item, index) => {
              let offset = (index - active + total) % total;
              if (offset > total / 2) offset -= total;
              if (n === 1) offset = 0;
              const isActive = offset === 0;
              const near = Math.abs(offset) === 1;
              return (
                <div
                  key={`${item.name}-${index}`}
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${(index % n) + 1} of ${n}: ${item.name}`}
                  aria-hidden={!isActive}
                  onClick={near ? () => go(offset) : undefined}
                  className={`[grid-area:1/1] will-change-transform motion-safe:transition-[transform,opacity,filter] motion-safe:duration-700 motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    isActive ? "z-10 opacity-100" : near ? "z-0 cursor-pointer opacity-0 md:opacity-40 md:hover:opacity-60" : "pointer-events-none z-0 opacity-0"
                  }`}
                  style={{
                    transform: `translateX(calc(${offset} * (100% + 1.5rem))) scale(${isActive ? 1 : 0.9})`,
                    filter: isActive || reduced ? undefined : "saturate(0.6)",
                  }}
                >
                  <TestimonialCard item={item} active={isActive} />
                </div>
              );
            })}
          </div>

          {n > 1 && (
            <div className="mt-10 flex items-center justify-center gap-6">
              <NavButton label="Previous testimonial" onClick={() => go(-1)} direction="left" />
              <div className="flex items-center gap-2" role="tablist" aria-label="Choose a testimonial">
                {items.map((item, i) => {
                  const on = i === logical;
                  return (
                    <button
                      key={item.name}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      aria-label={`Show testimonial from ${item.name}`}
                      onClick={() => goTo(i)}
                      className={`relative h-1.5 overflow-hidden rounded-full bg-ink/15 transition-[width,background-color] duration-500 hover:bg-ink/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt ${on ? "w-10" : "w-3"}`}
                    >
                      {on && (
                        <span
                          key={active}
                          aria-hidden="true"
                          className="absolute inset-y-0 left-0 rounded-full bg-cobalt"
                          style={{
                            width: paused ? "100%" : undefined,
                            animation: paused ? "none" : `testimonial-progress ${INTERVAL_MS}ms linear forwards`,
                          }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              <NavButton label="Next testimonial" onClick={() => go(1)} direction="right" />
            </div>
          )}
        </div>
      </Container>
      <style>{`@keyframes testimonial-progress { from { width: 0% } to { width: 100% } }`}</style>
    </section>
  );
}

function TestimonialCard({ item, active }: { item: Testimonial; active: boolean }) {
  return (
    <figure
      className={`group relative grid h-full overflow-hidden rounded-3xl border bg-card/80 backdrop-blur-xl transition-[box-shadow,border-color,transform] duration-500 md:grid-cols-[1.35fr_1fr] ${
        active ? "border-cobalt/25 shadow-lift motion-safe:hover:-translate-y-1" : "border-line shadow-card"
      }`}
    >
      {/* Left: the feedback, then the name */}
      <div className="relative order-2 flex flex-col p-8 sm:p-10 md:order-1 md:p-12">
        <span aria-hidden="true" className="pointer-events-none absolute -left-1 -top-12 select-none font-display text-[12rem] leading-none text-cobalt/[0.08] transition duration-700 group-hover:-translate-y-1 group-hover:text-cobalt/[0.12]">
          &ldquo;
        </span>
        <span aria-hidden="true" className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-cobalt/40 to-transparent" />
        <blockquote className="relative flex flex-1 items-center pt-6">
          <p className="font-display text-[1.3rem] leading-[1.5] tracking-[-0.01em] text-ink sm:text-[1.45rem] lg:text-[1.6rem]">
            &ldquo;{item.feedback}&rdquo;
          </p>
        </blockquote>
        <figcaption className="relative mt-8 border-t border-line pt-6">
          <span className="block text-lg font-semibold text-ink sm:text-xl">{item.name}</span>
          {(item.role || item.verified) && (
            <span className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink/60">
              {item.role && <span>{item.role}</span>}
              {item.verified && (
                <span className="inline-flex items-center gap-1 rounded-full border border-cobalt/25 bg-cobalt/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-cobalt">
                  <svg aria-hidden="true" viewBox="0 0 16 16" className="h-3 w-3"><path fill="currentColor" d="M6.6 11.2 3.4 8l1.1-1.1 2.1 2.1 4.9-4.9L12.6 5z" /></svg>
                  Verified user
                </span>
              )}
            </span>
          )}
        </figcaption>
      </div>

      {/* Right: a large photo */}
      <div className="relative order-1 aspect-[4/3] overflow-hidden md:order-2 md:aspect-auto md:min-h-[420px]">
        <Image
          src={item.image}
          alt={`Photo of ${item.name}`}
          fill
          sizes="(min-width: 1024px) 30vw, (min-width: 768px) 36vw, 100vw"
          loading="lazy"
          className="object-cover object-[50%_20%] transition-transform duration-700 motion-safe:group-hover:scale-[1.03]"
        />
        <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-ink/25 via-transparent to-transparent md:bg-gradient-to-r md:from-card/40 md:via-transparent" />
      </div>
    </figure>
  );
}

function NavButton({ label, onClick, direction }: { label: string; onClick: () => void; direction: "left" | "right" }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid h-11 w-11 place-items-center rounded-full border border-line bg-card text-ink shadow-card transition duration-300 hover:-translate-y-0.5 hover:border-cobalt/60 hover:text-cobalt hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt active:translate-y-0 active:scale-95"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" className={`h-4 w-4 ${direction === "left" ? "rotate-180" : ""}`}>
        <path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
