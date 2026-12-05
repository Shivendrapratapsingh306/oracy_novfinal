import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Future Minimal palette
        paper: "rgb(var(--c-paper) / <alpha-value>)",            // page background
        ink: { DEFAULT: "rgb(var(--c-ink) / <alpha-value>)", soft: "rgb(var(--c-ink-soft) / <alpha-value>)" }, // deep slate text
        line: "rgb(var(--c-line) / <alpha-value>)",             // borders and subtle surfaces
        card: "rgb(var(--c-card) / <alpha-value>)",             // cards
        cobalt: { DEFAULT: "rgb(var(--c-cobalt) / <alpha-value>)", deep: "rgb(var(--c-cobalt-deep) / <alpha-value>)", tint: "rgb(var(--c-cobalt-tint) / <alpha-value>)" }, // electric cobalt
        crimson: "rgb(var(--c-crimson) / <alpha-value>)", // accent words
        coffee: "rgb(var(--c-coffee) / <alpha-value>)",
        mute: { DEFAULT: "rgb(var(--c-mute) / <alpha-value>)", 2: "rgb(var(--c-mute-2) / <alpha-value>)" },
        // Dashboard additions
        onaccent: "rgb(var(--c-onaccent) / <alpha-value>)", // text on the accent colour
        surface: "rgb(var(--c-surface) / <alpha-value>)",          // light blue surfaces
        sub: "rgb(var(--c-sub) / <alpha-value>)",              // secondary text
        ok: "#10B981",               // success
        warn: "#F59E0B",             // warning
        bad: "#DC2626",              // error
      },
      fontFamily: {
        display: ["var(--font-display)", "var(--font-deva)", "var(--font-tel)", "var(--font-kan)", "var(--font-guru)", "var(--font-beng)", "var(--font-guj)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "var(--font-deva)", "var(--font-tel)", "var(--font-kan)", "var(--font-guru)", "var(--font-beng)", "var(--font-guj)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      fontSize: {
        hero: ["clamp(2.8rem, 7.4vw, 7.6rem)", { lineHeight: "0.98", letterSpacing: "-0.025em" }],
        display: ["clamp(2.2rem, 4.8vw, 4.4rem)", { lineHeight: "1.04", letterSpacing: "-0.02em" }],
        title: ["clamp(1.5rem, 2.3vw, 2.1rem)", { lineHeight: "1.1", letterSpacing: "-0.015em" }],
      },
      boxShadow: {
        card: "0 1px 2px rgba(14,18,38,0.04), 0 12px 32px -12px rgba(14,18,38,0.10)",
        lift: "0 24px 60px -24px rgba(91,80,232,0.30)",
      },
      maxWidth: { page: "1400px" },
    },
  },
  plugins: [],
};

export default config;
