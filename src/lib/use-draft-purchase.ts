"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { parseDraft, type DraftPurchase } from "./draft-purchase";

// Kept on the device, not in React state: buying means leaving for a
// shopping app, and a phone is free to kill this one meanwhile.

const listeners = new Set<() => void>();
// What the draft falls back to where storage is blocked or full.
const memory = new Map<string, string>();

function read(key: string): string {
  const held = memory.get(key);
  if (held !== undefined) return held;
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function write(key: string, draft: DraftPurchase) {
  const raw = JSON.stringify(draft);
  try {
    localStorage.setItem(key, raw);
    memory.delete(key);
  } catch {
    memory.set(key, raw);
  }
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

export function useDraftPurchase(key: string) {
  // null only while rendering on the server and hydrating.
  const raw = useSyncExternalStore<string | null>(subscribe, () => read(key), () => null);
  const draft = useMemo(() => parseDraft(raw), [raw]);
  const setDraft = useCallback((next: DraftPurchase) => write(key, next), [key]);
  return { draft, setDraft, ready: raw !== null };
}
