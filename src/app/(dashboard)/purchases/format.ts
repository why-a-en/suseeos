import type { PurchasePlatform } from "@/services/purchasing";

// Client-safe display helpers for Purchases — no db imports, so the record
// step and the edit form can use them in the browser.

export const PLATFORM_OPTIONS: { value: PurchasePlatform; label: string }[] = [
  { value: "lazada", label: "Lazada" },
  { value: "tiktok_shop", label: "TikTok Shop" },
  { value: "shopee", label: "Shopee" },
  { value: "shein", label: "Shein" },
  { value: "other", label: "Other" },
];

export function platformLabel(platform: PurchasePlatform): string {
  return PLATFORM_OPTIONS.find((p) => p.value === platform)?.label ?? platform;
}

/** "84,500 MMK" — whole kyat unless there's a fraction worth showing. */
export function formatMMK(amount: string | number): string {
  return `${Number(amount).toLocaleString("en-US", { maximumFractionDigits: 2 })} MMK`;
}
