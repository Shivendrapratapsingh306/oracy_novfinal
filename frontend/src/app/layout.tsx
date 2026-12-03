import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Fraunces, JetBrains_Mono } from "next/font/google";
import "@/styles/globals.css";
import { SmoothScroll } from "@/components/SmoothScroll";
import { ParticleLinks } from "@/components/ParticleLinks";
import { LiveBackground } from "@/components/LiveBackground";

const display = Fraunces({ weight: ["400", "500"], style: ["normal", "italic"], subsets: ["latin"], variable: "--font-display", display: "swap" });
const sans = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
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
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${sans.variable} ${mono.variable}`}>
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
        {children}
      </body>
    </html>
  );
}
