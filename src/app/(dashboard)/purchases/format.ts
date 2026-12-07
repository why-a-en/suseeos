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

/** The platform an older Purchase was recorded with; null on anything
 *  recorded since ADR-0013 stopped asking. */
export function platformLabel(platform: PurchasePlatform | null): string | null {
  if (!platform) return null;
  return PLATFORM_OPTIONS.find((p) => p.value === platform)?.label ?? platform;
}

/** A Purchase's name in lists and titles: its order number if it has one,
 *  else the platform an older one was recorded with, else just "Purchase". */
export function purchaseTitle(p: { platform: PurchasePlatform | null; platformOrderRef: string | null }): string {
  if (p.platformOrderRef) return `Order #${p.platformOrderRef}`;
  return platformLabel(p.platform) ?? "Purchase";
}

/** "1,250 THB" — the Supplier pays in baht (see docs/roadmap.md; an
 *  exchange rate comes later). Whole baht unless there's a fraction. */
export function formatTHB(amount: string | number): string {
  return `${Number(amount).toLocaleString("en-US", { maximumFractionDigits: 2 })} THB`;
}
