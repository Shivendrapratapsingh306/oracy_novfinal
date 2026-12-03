"use client";

import type { CSSProperties, ElementType, ReactNode } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { useInView } from "@/hooks/useInView";

type RevealProps = {
  children: ReactNode;
  as?: ElementType;
  delay?: number;
  variant?: "up" | "fade" | "scale";
  className?: string;
};

/** Scroll-triggered reveal. Respects reduced motion via CSS. */
export function Reveal({ children, as = "div", delay = 0, variant = "up", className = "" }: RevealProps) {
  const { ref, inView } = useInView<HTMLElement>();
  const Tag = as;
  return (
    <Tag
      ref={ref}
      data-variant={variant}
      className={`reveal ${inView ? "is-visible" : ""} ${className}`}
      style={{ "--d": `${delay}ms` } as CSSProperties}
    >
      {children}
    </Tag>
  );
}

type SplitTextProps = {
  text: string;
  accent?: string;
  as?: ElementType;
  className?: string;
  delay?: number;
};

/** Staggered word-by-word headline reveal with an optional cobalt italic accent. */
export function SplitText({ text, accent, as = "h2", className = "", delay = 0 }: SplitTextProps) {
  const { ref, inView } = useInView<HTMLElement>(0.3);
  const Tag = as;
  const { t, lang } = useLanguage();
  const shown = t(text);
  const words = shown.split(" ");
  // Mark the accent words (in the translated line, when it ends with the translated accent).
  const accentText = accent ? t(accent) : "";
  const accentWords = accentText && shown.endsWith(accentText) ? accentText.split(" ").length : 0;
  return (
    <Tag
      ref={ref}
      aria-label={shown}
      className={`split ${inView ? "is-visible" : ""} ${className}`}
      style={{ "--d": `${delay}ms` } as CSSProperties}
    >
      {words.map((word, i) => {
        const isAccent = lang === "en" ? word === accent : i >= words.length - accentWords && accentWords > 0;
        return (
          <span key={i} aria-hidden="true">
            <span className="w" style={{ "--i": i } as CSSProperties}>
              <span className={isAccent ? "font-display italic text-crimson" : ""}>{word}</span>
            </span>
            {i < words.length - 1 ? " " : ""}
          </span>
        );
      })}
    </Tag>
  );
}
