import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Ink & Champagne. Values live in CSS variables (src/styles/globals.css) so light/dark share one set of names.
        // "cobalt" is kept as the name of the brand accent (now champagne gold) so existing components follow the theme.
        paper: "rgb(var(--paper) / <alpha-value>)",
        ink: { DEFAULT: "rgb(var(--ink) / <alpha-value>)", soft: "rgb(var(--ink-soft) / <alpha-value>)" },
        line: "rgb(var(--line) / <alpha-value>)",
        card: "rgb(var(--card) / <alpha-value>)",
        cobalt: { DEFAULT: "rgb(var(--accent) / <alpha-value>)", deep: "rgb(var(--accent-deep) / <alpha-value>)", tint: "rgb(var(--accent-tint) / <alpha-value>)" },
        onaccent: "rgb(var(--on-accent) / <alpha-value>)",
        mute: { DEFAULT: "rgb(var(--mute) / <alpha-value>)", 2: "rgb(var(--mute-2) / <alpha-value>)" },
        surface: "rgb(var(--surface) / <alpha-value>)",
        sub: "rgb(var(--mute) / <alpha-value>)",
        ok: "rgb(var(--ok) / <alpha-value>)",
        warn: "rgb(var(--warn) / <alpha-value>)",
        bad: "rgb(var(--bad) / <alpha-value>)",
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      fontSize: {
        hero: ["clamp(3.1rem, 9.2vw, 9.5rem)", { lineHeight: "0.92", letterSpacing: "-0.03em" }],
        display: ["clamp(2.4rem, 6vw, 5.5rem)", { lineHeight: "0.98", letterSpacing: "-0.025em" }],
        title: ["clamp(1.6rem, 2.6vw, 2.4rem)", { lineHeight: "1.05", letterSpacing: "-0.015em" }],
      },
      boxShadow: {
        card: "0 1px 2px rgb(0 0 0 / 0.06), 0 16px 40px -16px rgb(0 0 0 / 0.35)",
        lift: "0 24px 60px -24px rgb(var(--accent) / 0.35)",
      },
      maxWidth: { page: "1400px" },
    },
  },
  plugins: [],
};

export default config;
