import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Fraunces, JetBrains_Mono, Noto_Sans_Devanagari, Noto_Sans_Telugu, Noto_Sans_Kannada, Noto_Sans_Gurmukhi, Noto_Sans_Bengali } from "next/font/google";
import "@/styles/globals.css";
import { SmoothScroll } from "@/components/SmoothScroll";
import { ParticleLinks } from "@/components/ParticleLinks";
import { LanguageProvider } from "@/components/LanguageProvider";
import { LiveBackground } from "@/components/LiveBackground";

const display = Fraunces({ weight: ["400", "500"], style: ["normal", "italic"], subsets: ["latin"], variable: "--font-display", display: "swap" });
const sans = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
// Indian-script fallbacks: the browser only downloads a script's font when that script is actually on the page.
const deva = Noto_Sans_Devanagari({ weight: ["400", "500", "600"], display: "swap", preload: false, subsets: ["devanagari"], variable: "--font-deva" });
const tel = Noto_Sans_Telugu({ weight: ["400", "500", "600"], display: "swap", preload: false, subsets: ["telugu"], variable: "--font-tel" });
const kan = Noto_Sans_Kannada({ weight: ["400", "500", "600"], display: "swap", preload: false, subsets: ["kannada"], variable: "--font-kan" });
const guru = Noto_Sans_Gurmukhi({ weight: ["400", "500", "600"], display: "swap", preload: false, subsets: ["gurmukhi"], variable: "--font-guru" });
const beng = Noto_Sans_Bengali({ weight: ["400", "500", "600"], display: "swap", preload: false, subsets: ["bengali"], variable: "--font-beng" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "ORACY — Beyond Answers. Towards Excellence.", template: "%s · ORACY" },
  description:
    "ORACY helps you prepare for interviews with personalised questions and feedback on your answers, voice and presence.",
};

export const viewport: Viewport = {
  themeColor: "#F6F7FB",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${sans.variable} ${mono.variable} ${deva.variable} ${tel.variable} ${kan.variable} ${guru.variable} ${beng.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("oracy.theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t}catch(e){}` }} />
      </head>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-cobalt focus:px-4 focus:py-2 focus:text-white">
          Skip to content
        </a>
        <LiveBackground />
        <ParticleLinks />
        <SmoothScroll />
        <LanguageProvider>{children}</LanguageProvider>
      </body>
    </html>
  );
}
