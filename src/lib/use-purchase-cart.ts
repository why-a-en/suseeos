"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { parseCart, type Cart } from "./purchase-cart";

// Kept on the device, not in React state: buying means leaving for a
// shopping app, and a phone is free to kill this one meanwhile.

const listeners = new Set<() => void>();
// What the cart falls back to where storage is blocked or full.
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

function write(key: string, cart: Cart) {
  const raw = JSON.stringify(cart);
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

export function usePurchaseCart(key: string) {
  // null only while rendering on the server and hydrating.
  const raw = useSyncExternalStore<string | null>(subscribe, () => read(key), () => null);
  const cart = useMemo(() => parseCart(raw), [raw]);
  const setCart = useCallback((next: Cart) => write(key, next), [key]);
  return { cart, setCart, ready: raw !== null };
}
