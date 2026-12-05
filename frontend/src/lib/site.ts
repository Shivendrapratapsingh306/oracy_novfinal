export const siteConfig = {
  name: "ORACY",
  tagline: "Beyond Answers. Towards Excellence.",
  photography: {
    hero: "https://imgcdn.stablediffusionweb.com/2025/1/16/7dfe4116-61b3-41c2-8778-5e9d4b41a83c.jpg",
    preview: "/landing/interview-preview.webp",
    cta: null,
  },
  apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000/api/v1",
  interviewApiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1",
} as const;

export const navLinks = [
  { label: "Features", href: "/#features" },
  { label: "How It Works", href: "/#how-it-works" },
] as const;

export const MAX_RESUME_MB = 5;
