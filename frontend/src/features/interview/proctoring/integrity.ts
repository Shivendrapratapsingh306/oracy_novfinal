import type { ProctorCode, ProctorWarning } from "@/features/questionnaire/useProctor";

/** Points taken off a 100-point integrity score for each rule broken. Same table as backend/app/services/proctoring.py. */
export const PENALTY: Record<ProctorCode, number> = {
  phone: 30, multiple_faces: 30, other_voice: 20, tab_switch: 20, camera_off: 20, second_screen: 20, devtools: 20,
  screenshot: 20, window_blur: 15, fullscreen_exit: 15, no_face: 15, looking_away: 10, talking: 10, other: 10,
  book: 25, second_device: 25, typing: 15, copy_paste: 15, face_far: 10,
};

/** Strict exam mode: these rules count as two warnings at once. */
export const SEVERE: Partial<Record<ProctorCode, number>> = {
  phone: 2, multiple_faces: 2, second_device: 2, second_screen: 2, devtools: 2,
};

export const RULE_LABEL: Record<ProctorCode, string> = {
  phone: "Mobile phone in view", multiple_faces: "Another person in view", other_voice: "Another voice heard",
  tab_switch: "Switched tab or app", camera_off: "Camera turned off", second_screen: "Second screen connected",
  devtools: "Developer tools shortcut", screenshot: "Screenshot key pressed", window_blur: "Left the interview window",
  fullscreen_exit: "Exited full screen", no_face: "Face not visible", looking_away: "Looked away too long",
  talking: "Talking heard", other: "Other rule", book: "Book or notes in view", second_device: "Second laptop or screen in view",
  typing: "Typing during interview", copy_paste: "Copy or paste attempt", face_far: "Face too far from camera",
};

export interface IntegritySummary { score: number; band: "High" | "Medium" | "Low"; byRule: { code: ProctorCode; label: string; count: number }[] }

export function integrity(warnings: Pick<ProctorWarning, "code">[], terminated: boolean): IntegritySummary {
  const counts = new Map<ProctorCode, number>();
  for (const w of warnings) counts.set(w.code, (counts.get(w.code) ?? 0) + 1);
  let score = 100;
  for (const [code, count] of counts) score -= PENALTY[code] * count;
  if (terminated) score = Math.min(score, 40);
  score = Math.max(0, score);
  return {
    score,
    band: score >= 80 ? "High" : score >= 50 ? "Medium" : "Low",
    byRule: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([code, count]) => ({ code, label: RULE_LABEL[code], count })),
  };
}

/** True when the browser reports more than one monitor (Chromium's Window Management API). */
export function hasSecondScreen(): boolean {
  return typeof window !== "undefined" && (window.screen as Screen & { isExtended?: boolean }).isExtended === true;
}
