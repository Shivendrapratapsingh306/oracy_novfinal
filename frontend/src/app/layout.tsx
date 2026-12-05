import type { Metadata, Viewport } from "next";
import "@/styles/globals.css";
import { BackgroundFx } from "@/components/BackgroundFx";
import { LanguageProvider } from "@/components/LanguageProvider";

// Fonts load from Google Fonts in the browser (not at build time, so a Google Fonts hiccup cannot break the build).
// The CSS variables used by Tailwind are set in globals.css. Indian-script fonts only download when that script is shown.
const FONTS_URL = "https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,400;0,500;1,400;1,500"
  + "&family=Plus+Jakarta+Sans:wght@300..800&family=JetBrains+Mono:wght@400;500"
  + "&family=Noto+Sans+Devanagari:wght@400;500;600&family=Noto+Sans+Telugu:wght@400;500;600&family=Noto+Sans+Kannada:wght@400;500;600"
  + "&family=Noto+Sans+Gurmukhi:wght@400;500;600&family=Noto+Sans+Bengali:wght@400;500;600&family=Noto+Sans+Gujarati:wght@400;500;600&display=swap";

export const metadata: Metadata = {
  title: { default: "ORACY — Beyond Answers. Towards Excellence.", template: "%s · ORACY" },
  description:
    "ORACY helps you prepare for interviews with personalised questions and feedback on your answers, voice and presence.",
};

export const viewport: Viewport = {
  themeColor: "#EEE4D3",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href={FONTS_URL} />
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("oracy.theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t}catch(e){}` }} />
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-cobalt focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <BackgroundFx />
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
