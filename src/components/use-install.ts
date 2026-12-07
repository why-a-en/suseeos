"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  clearInstallPrompt,
  detectInstallPlatform,
  getInstallPrompt,
  onInstallPromptAvailable,
  type InstallPlatform,
} from "@/lib/install-prompt";

/**
 * One answer to "can this person install the app, and how?" — shared by the
 * top-of-screen InstallBanner and Settings' InstallAppRow so the two never
 * disagree.
 *
 * Read through useSyncExternalStore rather than a mount effect: the banner
 * lives in every tab screen's TopBar, which remounts on each tab switch, and
 * an effect would render nothing first and pop the banner in a frame later
 * every time. With an external store, client-side navigations read the real
 * value on the first render; only the initial hydration starts from the
 * server's `null` (and that's behind the splash screen anyway).
 *
 * The snapshot is a string, not an object, so it's stable between reads
 * without memoising.
 */

/** Set when the native prompt is accepted or `appinstalled` fires — the page
 *  is still running in the browser tab at that moment, so display-mode alone
 *  wouldn't say "installed" until the next launch. */
let installedThisSession = false;
const subscribers = new Set<() => void>();
const notify = () => subscribers.forEach((cb) => cb());

function isStandalone(): boolean {
  return (
    installedThisSession ||
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS's own flag, set for home-screen launches.
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function getSnapshot(): string {
  const platform = detectInstallPlatform(navigator.userAgent, {
    standalone: isStandalone(),
    maxTouchPoints: navigator.maxTouchPoints,
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
  });
  return `${platform}:${getInstallPrompt() ? 1 : 0}`;
}

const getServerSnapshot = () => null;

function subscribe(cb: () => void): () => void {
  subscribers.add(cb);
  const offPrompt = onInstallPromptAvailable(cb);
  const mq = window.matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", cb);
  const onInstalled = () => {
    installedThisSession = true;
    clearInstallPrompt();
    notify();
  };
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    subscribers.delete(cb);
    offPrompt();
    mq.removeEventListener("change", cb);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

export interface InstallState {
  /** `null` until the client has rendered — render nothing for it. */
  platform: InstallPlatform | null;
  /** Chrome's one-tap `beforeinstallprompt` is in hand. */
  canPrompt: boolean;
  /** Opens the native install dialog. Only meaningful when `canPrompt`. */
  install: () => Promise<void>;
}

export function useInstall(): InstallState {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const install = useCallback(async () => {
    const event = getInstallPrompt();
    if (!event) return;
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "accepted") installedThisSession = true;
    // Single-use either way: Chrome never re-fires it for this page load. A
    // dismissal therefore drops the banner back to the menu instructions.
    clearInstallPrompt();
    notify();
  }, []);

  if (snap === null) return { platform: null, canPrompt: false, install };
  const [platform, prompt] = snap.split(":");
  return { platform: platform as InstallPlatform, canPrompt: prompt === "1", install };
}
