export const LANGUAGES = [
  { code: "en", native: "English", short: "EN" },
  { code: "hi", native: "हिन्दी", short: "हिं" },
  { code: "te", native: "తెలుగు", short: "తె" },
  { code: "kn", native: "ಕನ್ನಡ", short: "ಕನ್" },
  { code: "mr", native: "मराठी", short: "मरा" },
  { code: "pa", native: "ਪੰਜਾਬੀ", short: "ਪੰਜਾ" },
  { code: "bn", native: "বাংলা", short: "বাং" },
  { code: "gu", native: "ગુજરાતી", short: "ગુજ" },
] as const;

export type Lang = (typeof LANGUAGES)[number]["code"];
export const LANG_KEY = "oracy.lang";
export const isLang = (v: unknown): v is Lang => LANGUAGES.some((l) => l.code === v);

/** Collapse whitespace so JSX line breaks never stop a string from matching. */
export const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
