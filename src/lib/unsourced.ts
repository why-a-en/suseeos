/**
 * Why an item was handed to Support as Unsourced, and how each reason
 * reads (docs/adr/0013-unsourced-and-buy-sheet.md). Client-safe — the buy
 * sheet and the Unsourced screens import it; services/sourcing.ts checks it
 * against the `unsourced_reason` enum.
 */
export const UNSOURCED_REASONS = ["sold_out", "not_found", "too_expensive", "short", "other"] as const;
export type UnsourcedReason = (typeof UNSOURCED_REASONS)[number];

/** The reasons a Supplier picks from in the buy sheet. `short` isn't one:
 *  the record step sets it when a checkout got fewer than were ordered. */
export const PICKABLE_REASONS = ["sold_out", "not_found", "too_expensive", "other"] as const satisfies readonly UnsourcedReason[];

export const UNSOURCED_REASON_LABEL: Record<UnsourcedReason, string> = {
  sold_out: "Sold out everywhere",
  not_found: "Can't find it anywhere",
  too_expensive: "Price went up too much",
  short: "Couldn't get enough",
  other: "Something else",
};
