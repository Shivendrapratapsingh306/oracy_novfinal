"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DomTranslator } from "@/lib/i18n/domTranslate";
import { LANG_KEY, isLang, normalize, type Lang } from "@/lib/i18n/languages";

type Dict = Record<string, string>;
const loaders: Record<Exclude<Lang, "en">, () => Promise<{ default: Dict }>> = {
  hi: () => import("@/lib/i18n/dict/hi.json"),
  te: () => import("@/lib/i18n/dict/te.json"),
  kn: () => import("@/lib/i18n/dict/kn.json"),
  mr: () => import("@/lib/i18n/dict/mr.json"),
  pa: () => import("@/lib/i18n/dict/pa.json"),
  bn: () => import("@/lib/i18n/dict/bn.json"),
  gu: () => import("@/lib/i18n/dict/gu.json"),
};

/** Google Fonts family for each language's script; loaded only when that language is chosen. */
const SCRIPT_FONT: Record<Exclude<Lang, "en">, string> = {
  hi: "Noto+Sans+Devanagari", mr: "Noto+Sans+Devanagari", te: "Noto+Sans+Telugu", kn: "Noto+Sans+Kannada",
  pa: "Noto+Sans+Gurmukhi", bn: "Noto+Sans+Bengali", gu: "Noto+Sans+Gujarati",
};
function loadScriptFont(lang: Exclude<Lang, "en">) {
  const id = `font-${SCRIPT_FONT[lang]}`;
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${SCRIPT_FONT[lang]}:wght@400;500;600&display=swap`;
  document.head.appendChild(link);
}

interface Ctx { lang: Lang; setLang: (l: Lang) => void; t: (s: string) => string }
const LanguageContext = createContext<Ctx>({ lang: "en", setLang: () => {}, t: (s) => s });
export const useLanguage = () => useContext(LanguageContext);

/** Keeps the chosen language, loads its word list on demand and translates the page text. Anything without a translation stays in English. */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  const [dict, setDict] = useState<Dict | null>(null);
  const translator = useRef<DomTranslator | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (isLang(saved)) setLangState(saved);
    } catch { /* storage blocked: stay in English */ }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    let cancelled = false;
    if (lang === "en") { setDict(null); return; }
    loadScriptFont(lang);
    loaders[lang]().then((m) => { if (!cancelled) setDict(m.default); }).catch(() => { if (!cancelled) setDict(null); });
    return () => { cancelled = true; };
  }, [lang]);

  useEffect(() => {
    translator.current ??= new DomTranslator();
    translator.current.setDict(dict);
  }, [dict]);

  useEffect(() => () => translator.current?.stop(), []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ }
  }, []);

  const t = useCallback((s: string) => (dict ? dict[normalize(s)] ?? s : s), [dict]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
