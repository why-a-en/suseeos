export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    /** Set by the blocking inline script in layout.tsx's <head> — see its
     *  own comment for why capture has to start there, before any JS
     *  bundle, rather than from a React effect. */
    __pwaInstall?: BeforeInstallPromptEvent | null;
  }
}

/**
 * Capture for `beforeinstallprompt`, independent of any one component's
 * lifecycle. Chrome fires this event once, early — often on the very first
 * page of the session (`/login`, before anyone's even authenticated), and
 * frequently before React has even hydrated on a cold load. Two capture
 * paths exist for that reason:
 *
 * 1. A plain inline `<script>` in layout.tsx's `<head>`, which runs during
 *    HTML parsing — before any JS bundle downloads, let alone hydrates —
 *    and stores the event on `window.__pwaInstall`. This is what actually
 *    wins the race on a cold load; without it, Chrome shows its own
 *    automatic mini-infobar instead (that's what appeared on /login), and
 *    by the time this module or any React component gets a chance to
 *    listen, the one-shot event is already spent.
 * 2. `initInstallPromptCapture()`, called from the root layout's
 *    `InstallPromptListener` — a normal React-side listener, for the
 *    (typical, on any *later* navigation) case where hydration has long
 *    since finished by the time Chrome's criteria resolve.
 *
 * `getInstallPrompt()` checks both; whichever path won the race, callers
 * don't need to know which.
 */
let capturedEvent: BeforeInstallPromptEvent | null = null;
let initialized = false;
const listeners = new Set<(e: BeforeInstallPromptEvent) => void>();

export function getInstallPrompt(): BeforeInstallPromptEvent | null {
  if (typeof window !== "undefined" && window.__pwaInstall) return window.__pwaInstall;
  return capturedEvent;
}

/** Notifies callers already mounted if the event arrives after they asked —
 *  covers the (rarer) case where Chrome's install criteria resolve while
 *  the interested component is already on screen. Returns an unsubscribe. */
export function onInstallPromptAvailable(cb: (e: BeforeInstallPromptEvent) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Single-use, same as the event itself — call after `.prompt()` resolves. */
export function clearInstallPrompt(): void {
  capturedEvent = null;
  if (typeof window !== "undefined") window.__pwaInstall = null;
}

export function initInstallPromptCapture(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    capturedEvent = e as BeforeInstallPromptEvent;
    listeners.forEach((cb) => cb(capturedEvent!));
  });
}

/**
 * Where this page is running, as far as installing it is concerned. Pure —
 * takes the UA and a couple of facts rather than reading `window` — so the
 * branching can be tested without a browser.
 *
 * - `installed`: already launched from the home screen.
 * - `ios`: iPhone/iPad in a browser that offers "Add to Home Screen" in its
 *   Share sheet — Safari, and since iOS 16.4 Chrome/Edge/Firefox too. Apple
 *   exposes no API to start that from a page (no `beforeinstallprompt`, no
 *   `navigator.install`), so the best we can do is point at the button.
 * - `ios-inapp`: an app's built-in browser (Facebook, Instagram, LINE…).
 *   Those have no Add to Home Screen at all; the only way forward is to
 *   open the page in Safari first.
 * - `android`: a real Android browser — Chrome fires `beforeinstallprompt`
 *   for a true one-tap install; others still offer it from their menu.
 * - `android-inapp`: an Android WebView (`; wv)` in the UA) — same story as
 *   `ios-inapp`, open in Chrome first.
 * - `desktop`: anything else. Not nagged — this is a phone app, and the
 *   Settings row still offers install where the browser supports it.
 */
export type InstallPlatform = "installed" | "ios" | "ios-inapp" | "android" | "android-inapp" | "desktop";

const IN_APP_UA = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Messenger|TikTok|musical_ly|Snapchat|Twitter/i;

export function detectInstallPlatform(
  ua: string,
  opts: { standalone: boolean; maxTouchPoints?: number; coarsePointer?: boolean },
): InstallPlatform {
  if (opts.standalone) return "installed";
  // iPadOS 13+ reports a desktop Mac UA; touch support is what gives it away.
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (opts.maxTouchPoints ?? 0) > 1);
  if (isIOS) return IN_APP_UA.test(ua) ? "ios-inapp" : "ios";
  if (/Android/.test(ua)) return IN_APP_UA.test(ua) || /; wv\)/.test(ua) ? "android-inapp" : "android";
  // Chrome on Android tablets defaults to "desktop site", sending a Linux
  // desktop UA. A touch-first primary pointer is what still marks it as a
  // tablet; its install flow (Chrome prompt, or ⋮ → Install) is Android's.
  if (opts.coarsePointer) return "android";
  return "desktop";
}
