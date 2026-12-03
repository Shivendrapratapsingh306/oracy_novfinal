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
        mute: { DEFAULT: "rgb(var(--c-mute) / <alpha-value>)", 2: "rgb(var(--c-mute-2) / <alpha-value>)" },
        // Dashboard additions
        surface: "rgb(var(--c-surface) / <alpha-value>)",          // light blue surfaces
        sub: "rgb(var(--c-sub) / <alpha-value>)",              // secondary text
        ok: "#10B981",               // success
        warn: "#F59E0B",             // warning
        bad: "#DC2626",              // error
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
        card: "0 1px 2px rgba(21,28,44,0.04), 0 12px 32px -12px rgba(21,28,44,0.10)",
        lift: "0 24px 60px -24px rgba(40,95,232,0.28)",
      },
      maxWidth: { page: "1400px" },
    },
  },
  plugins: [],
};

export default config;
