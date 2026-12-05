"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authFetch } from "./auth";
import { useSession } from "@/hooks/useSession";

export interface AdminOverview {
  generated_at: string;
  days: number;
  totals: {
    users: number; new_users_7d: number; active_users_7d: number; interviews: number; completed: number; abandoned: number;
    avg_overall: number | null; avg_speech: number | null; avg_body: number | null; proctored: number;
    avg_integrity: number | null; terminated: number;
  };
  daily: { date: string; signups: number; interviews: number; avg_overall: number | null }[];
  top_roles: { role: string; count: number }[];
  score_distribution: { band: string; count: number }[];
  integrity_bands: Record<"High" | "Medium" | "Low", number>;
  warning_codes: { code: string; count: number }[];
}

export interface AdminUser {
  id: string; name: string; email: string; created_at: string; last_login_at: string | null; last_interview_at: string | null;
  interviews: number; completed: number; avg_overall: number | null; avg_integrity: number | null; is_admin: boolean;
  last_seen_at: string | null; online: boolean; login_count: number; location: string | null; signup_location: string | null;
  device: string | null; ip: string | null;
}

export interface AdminInterview {
  id: string; user_id: string; user_name: string | null; user_email: string | null; role: string; status: string;
  started_at: string; duration_ms: number; overall: number | null; speech_score: number | null; body_score: number | null;
  integrity: number | null; warnings: number; terminated: boolean;
}

export interface AdminLog {
  id: string; type: string; user_id: string | null; email: string | null; meta: Record<string, unknown>; at: string;
  location: string | null; ip: string | null; device: string | null; os: string | null; browser: string | null; timezone: string | null;
}

export interface AdminTracking {
  days: number;
  online_now: { id: string; name: string; email: string; last_seen_at: string; location: string | null; device: string | null }[];
  counts: Record<"login" | "signup" | "login_failed" | "logout", number>;
  recent: AdminLog[];
  locations: { label: string; count: number }[]; countries: { label: string; count: number }[];
  devices: { label: string; count: number }[]; systems: { label: string; count: number }[]; browsers: { label: string; count: number }[];
  by_hour_utc: number[];
}

export interface SavedAnswer { q: string; kind: "technical" | "behavioural"; topic: string; score: number; verdict: string; criteria: Record<string, number>; correct: string; missing: string }

export interface AdminUserDetail {
  user: { id: string; name: string; email: string; created_at: string; last_login_at?: string; last_seen_at?: string; login_count?: number;
    is_admin: boolean; location: string | null; signup_location: string | null };
  interviews: AdminInterview[];
  activity: AdminLog[];
}

export interface AdminInterviewDetail extends AdminInterview {
  transcript: { speaker: "interviewer" | "candidate"; text: string; at_ms: number }[];
  proctoring: { events: { at_ms: number; code: string; reason: string; snapshot?: string | null }[]; terminated: boolean; integrity?: { score: number; band: string } } | null;
  answers: SavedAnswer[];
}

async function get<T>(path: string): Promise<T> {
  const response = await authFetch(`/admin${path}`, { cache: "no-store" });
  if (response.status === 403) throw new Error("Admin access only. Ask the site owner to add your email to ADMIN_EMAILS.");
  if (!response.ok) throw new Error(`Admin request failed (${response.status}).`);
  return response.json() as Promise<T>;
}

const qs = (params: Record<string, string | number | boolean | undefined>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== "" && v !== false).map(([k, v]) => [k, String(v)])).toString();

export const adminApi = {
  overview: (days: number) => get<AdminOverview>(`/overview?${qs({ days })}`),
  users: (q: string, skip = 0, limit = 50) => get<{ total: number; users: AdminUser[] }>(`/users?${qs({ q, skip, limit })}`),
  user: (id: string) => get<AdminUserDetail>(`/users/${encodeURIComponent(id)}`),
  interviews: (status: string, flagged: boolean, skip = 0, limit = 50) =>
    get<{ total: number; interviews: AdminInterview[] }>(`/interviews?${qs({ status, flagged, skip, limit })}`),
  interview: (id: string) => get<AdminInterviewDetail>(`/interviews/${encodeURIComponent(id)}`),
  tracking: (days: number) => get<AdminTracking>(`/tracking?${qs({ days })}`),
  logs: (type: string, q: string, skip = 0, limit = 100) =>
    get<{ total: number; types: string[]; logs: AdminLog[] }>(`/logs?${qs({ type, q, skip, limit })}`),
};

let cached: { token: string; admin: boolean } | null = null;

/** Whether the signed-in user may open the admin panel (asks /auth/me once per sign-in). */
export function useIsAdmin(): boolean | null {
  const session = useSession();
  const [admin, setAdmin] = useState<boolean | null>(cached && session && cached.token === session.token ? cached.admin : null);
  useEffect(() => {
    if (!session) { setAdmin(false); return; }
    if (cached?.token === session.token) { setAdmin(cached.admin); return; }
    let cancelled = false;
    authFetch("/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { is_admin: false }))
      .then((me: { is_admin?: boolean }) => {
        cached = { token: session.token, admin: Boolean(me.is_admin) };
        if (!cancelled) setAdmin(cached.admin);
      })
      .catch(() => { if (!cancelled) setAdmin(false); });
    return () => { cancelled = true; };
  }, [session]);
  return admin;
}

/** Turns table rows into a CSV download (opens in Excel). */
export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const cell = (value: unknown) => {
    const text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = [headers.join(","), ...rows.map((row) => headers.map((h) => cell(row[h])).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Candidate pages (interview, quiz) send admins back to the admin panel. */
export function useCandidateOnly() {
  const isAdmin = useIsAdmin();
  const router = useRouter();
  useEffect(() => { if (isAdmin) router.replace("/dashboard/admin"); }, [isAdmin, router]);
}
