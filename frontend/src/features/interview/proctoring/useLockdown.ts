import { useEffect, useRef, useState } from "react";
import type { ProctorCode } from "@/features/questionnaire/useProctor";
import { hasSecondScreen } from "./integrity";

/**
 * Keeps the candidate inside the interview while it is live:
 * - no leaving the page: links, the back button and closing / refreshing the tab are blocked (End interview is the way out)
 * - full screen is required; leaving it shows a cover until the candidate returns
 * - copy, paste, right-click, text selection, printing, saving and view-source are blocked
 * - developer-tools shortcuts and the Print Screen key count as warnings
 * - plugging in a second screen during the interview counts as a warning
 * Browsers never let a page block Alt+Tab, the Windows key or closing the browser; those are caught as tab/window
 * switches by useProctor instead.
 */
export function useLockdown(active: boolean, warn: (reason: string, code: ProctorCode) => void) {
  const [fullscreen, setFullscreen] = useState(true);
  const [blocked, setBlocked] = useState("");
  const warnRef = useRef(warn);
  warnRef.current = warn;

  useEffect(() => {
    if (!active) return;
    const say = (text: string) => {
      setBlocked(text);
      window.setTimeout(() => setBlocked((current) => (current === text ? "" : current)), 3500);
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!link) return;
      event.preventDefault();
      event.stopPropagation();
      say("You can't leave during the interview. Use End interview to finish first.");
    };
    history.pushState(history.state, "", location.href);
    const onPopState = () => {
      history.pushState(history.state, "", location.href);
      say("The back button is disabled during the interview. Use End interview to leave.");
    };
    const block = (event: Event) => event.preventDefault();
    // Copy / paste / cut attempts are blocked and count as a warning (searching for answers).
    const blockAndWarn = (event: Event) => {
      event.preventDefault();
      warnRef.current("Copy and paste are not allowed during the interview.", "copy_paste");
    };
    // There is nothing to type in the interview, so a burst of typing means another window or a note.
    let keyTimes: number[] = [];
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      const devtools = key === "f12" || (mod && event.shiftKey && ["i", "j", "c"].includes(key)) || (event.metaKey && event.altKey && ["i", "j", "c"].includes(key));
      if (devtools) {
        event.preventDefault();
        warnRef.current("Developer tools are not allowed during the interview.", "devtools");
        return;
      }
      if (mod && ["c", "v", "x", "a", "p", "s", "u", "f", "r"].includes(key)) {
        event.preventDefault();
        say("Shortcuts are disabled during the interview.");
      }
      if (key === "f5") { event.preventDefault(); say("Refreshing is disabled during the interview."); }
      if (!mod && !event.altKey && event.key.length === 1) {
        const now = Date.now();
        keyTimes = keyTimes.filter((t) => now - t < 10000).concat(now);
        if (keyTimes.length >= 8) {
          keyTimes = [];
          warnRef.current("Typing was detected during the interview.", "typing");
        }
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "PrintScreen") warnRef.current("Screenshots are not allowed during the interview.", "screenshot");
    };
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    const onScreenChange = () => { if (hasSecondScreen()) warnRef.current("A second screen was connected.", "second_screen"); };
    const screen = window.screen as Screen & EventTarget;

    setFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("fullscreenchange", onFullscreen);
    screen.addEventListener?.("change", onScreenChange);
    const blockedEvents = ["contextmenu", "dragstart", "selectstart"] as const;
    const warnedEvents = ["copy", "cut", "paste"] as const;
    for (const name of blockedEvents) document.addEventListener(name, block);
    for (const name of warnedEvents) document.addEventListener(name, blockAndWarn);
    document.body.classList.add("select-none");
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("fullscreenchange", onFullscreen);
      screen.removeEventListener?.("change", onScreenChange);
      for (const name of blockedEvents) document.removeEventListener(name, block);
      for (const name of warnedEvents) document.removeEventListener(name, blockAndWarn);
      document.body.classList.remove("select-none");
    };
  }, [active]);

  const enterFullscreen = () => document.documentElement.requestFullscreen?.().catch(() => undefined);
  return { fullscreen, blocked, enterFullscreen };
}
