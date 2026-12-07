import type { ItemStatus } from "./item-status";

/**
 * An Order's own status, derived from its Order Items, never stored
 * (docs/adr/0010-order-status.md). Deliberately a different vocabulary
 * from an item's: an item is To buy → … → Sent; an Order is one of these.
 *
 * - draft     — not placed yet (orders.placed_at is null).
 * - pending   — placed, and at least one item is still in progress
 *               (To buy, Unsourced, Purchased, Received or Packed).
 * - completed — nothing in progress, and at least one item was Sent; any
 *               others were Cancelled.
 * - cancelled — nothing in progress and nothing Sent: every item Cancelled.
 *
 * services/order-status.ts holds the same rules as SQL, for filtering the
 * Order log; tests/order-status.test.ts checks the two agree.
 */
export type OrderStatus = "draft" | "pending" | "completed" | "cancelled";

/** Item statuses that mean "still in progress". */
export const OPEN_ITEM_STATUSES = ["to_buy", "unsourced", "purchased", "received", "packed"] as const satisfies readonly ItemStatus[];

export function orderStatusOf(placed: boolean, items: readonly { status: ItemStatus | string }[]): OrderStatus {
  if (!placed) return "draft";
  if (items.some((i) => (OPEN_ITEM_STATUSES as readonly string[]).includes(i.status))) return "pending";
  if (items.some((i) => i.status === "sent")) return "completed";
  return "cancelled";
}

/** "1 of 3 sent" — progress across the items that are still going to the
 *  customer (cancelled ones left out). Null when there's nothing to count. */
export function orderProgress(items: readonly { status: ItemStatus | string }[]): string | null {
  const live = items.filter((i) => i.status !== "cancelled");
  if (live.length === 0) return null;
  return `${live.filter((i) => i.status === "sent").length} of ${live.length} sent`;
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  draft: "Draft",
  pending: "Pending",
  completed: "Completed",
  cancelled: "Cancelled",
};

/** Badge tone per status — pill-shaped free labels, so an Order's status
 *  never looks like an item's square lifecycle chip. */
export const ORDER_STATUS_TONE: Record<OrderStatus, "neutral" | "accent" | "quiet" | "danger"> = {
  draft: "neutral",
  pending: "quiet",
  completed: "accent",
  cancelled: "danger",
};

/** Narrows an untrusted ?status= (or a filter forwarded back through a
 *  Server Action) to a status, defaulting to Pending — the Order log's
 *  default view. */
export function parseOrderStatus(value: unknown): OrderStatus {
  return value === "draft" || value === "completed" || value === "cancelled" ? value : "pending";
}
