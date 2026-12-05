"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { authFetch, getSession } from "./auth";

type ClientEvent = "page_view" | "quiz_completed" | "report_downloaded";

/** Reports the signed-in user's activity to the admin log. Never throws. */
export function track(type: ClientEvent, meta: Record<string, string | number | boolean | null> = {}, path?: string) {
  if (!getSession()) return;
  void authFetch("/activity", {
    method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
    body: JSON.stringify({ type, path: path ?? window.location.pathname, meta }),
  }).catch(() => undefined);
}

/** Logs a page view whenever the signed-in user opens a page (the server ignores repeats within 20 s). */
export function usePageViews() {
  const pathname = usePathname();
  useEffect(() => { if (pathname) track("page_view", {}, pathname); }, [pathname]);
}
