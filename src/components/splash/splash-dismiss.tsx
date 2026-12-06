"use client";

import { useEffect } from "react";

/** How far into the splash timeline the intro is complete: the wordmark has
 *  resolved (74% of --dur-splash's 4.4s). Dismissing earlier would cut the
 *  coin's landing short; the remaining glow tail overlaps the fade. */
const INTRO_MS = 3300;
/** With reduced motion the splash is a still mark: hold it just long enough
 *  not to read as a flash. */
const STILL_MS = 300;
/** Upper bound for the fade (--dur-sheet is 440ms) in case transitionend
 *  never fires — a backgrounded tab, or an interrupted transition. */
const FADE_FALLBACK_MS = 700;

/**
 * Takes the launch splash (splash-screen.tsx) away. Mounted in the root
 * layout, so this effect runs once per document, after the app has hydrated —
 * which is the "ready" signal: from here on the page underneath is
 * interactive. It then waits out whatever is left of the intro, measured
 * from the splash's own animation clock rather than from navigation start,
 * since the animation only starts once the HTML paints.
 *
 * A tap anywhere on the splash skips straight to the fade.
 *
 * The node is hidden with a data attribute, never removed: it is React-owned
 * markup, and pulling it out from under React would break the root layout's
 * next reconciliation.
 */
export function SplashDismiss() {
  useEffect(() => {
    const el = document.getElementById("splash");
    if (!el || el.dataset.state) return;

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const clock = el.querySelector(".splash-word")?.getAnimations?.()[0];
    const elapsed = typeof clock?.currentTime === "number" ? clock.currentTime : performance.now();
    const wait = Math.max(0, (still ? STILL_MS : INTRO_MS) - elapsed);

    let fallback: ReturnType<typeof setTimeout> | undefined;
    const gone = () => {
      clearTimeout(fallback);
      el.dataset.state = "gone";
    };
    const onFadeEnd = (e: TransitionEvent) => {
      if (e.target === el && e.propertyName === "opacity") gone();
    };
    const hide = () => {
      if (el.dataset.state) return;
      el.dataset.state = "out";
      el.addEventListener("transitionend", onFadeEnd);
      fallback = setTimeout(gone, FADE_FALLBACK_MS);
    };

    const timer = setTimeout(hide, wait);
    el.addEventListener("pointerdown", hide);
    return () => {
      clearTimeout(timer);
      el.removeEventListener("pointerdown", hide);
      el.removeEventListener("transitionend", onFadeEnd);
    };
  }, []);

  return null;
}
