/**
 * The candidate's skill profile, kept in this browser only (localStorage).
 *  - resume: skills / projects / role from the last resume analysis (saved by Interview setup).
 *  - mastery: ability score (theta) per subject, learned from quiz answers (saved by the adaptive quiz).
 * Both the quiz and the interview read it to personalise questions.
 */

export interface ResumeProfile { role: string; skills: string[]; missing: string[]; projects: string[]; savedAt: number }
export interface Mastery { theta: number; answered: number; correct: number; updatedAt: number }
export type MasteryMap = Record<string, Mastery>;

const RESUME_KEY = "oracy.profile.resume";
const MASTERY_KEY = "oracy.profile.mastery";

function read<T>(key: string): T | null {
  try {
    const raw = typeof window === "undefined" ? null : window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked: personalisation just starts fresh */ }
}

export function loadResumeProfile(): ResumeProfile | null { return read<ResumeProfile>(RESUME_KEY); }
export function saveResumeProfile(profile: Omit<ResumeProfile, "savedAt">) { write(RESUME_KEY, { ...profile, savedAt: Date.now() }); }

export function loadMastery(): MasteryMap { return read<MasteryMap>(MASTERY_KEY) ?? {}; }
export function saveMastery(map: MasteryMap) { write(MASTERY_KEY, map); }
