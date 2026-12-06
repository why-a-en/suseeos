/**
 * Whether an Order can be sent, derived from its Order Items rather than
 * stored (docs/adr/0009-partial-purchase-and-order-level-send.md). Pure, so
 * Parcels' list, its filter and the parcel page all compute it the same way.
 *
 * Only *open* items count — Cancelled ones are never coming, Completed ones
 * already went out (a "Send what's here" earlier). An Order is ready when it
 * has open items and every one of them is Packed.
 */

export type SiblingStatus = "pending" | "purchased" | "received" | "packed" | "completed" | "cancelled";

export interface Sibling {
  id: string;
  status: SiblingStatus;
  productName: string;
  quantity: number;
  /** The remainder of a line the Supplier could only partly buy. */
  short: boolean;
}

export interface Readiness {
  ready: boolean;
  /** Open items already Packed. */
  packed: number;
  /** Open items: everything not Cancelled or Completed. */
  open: number;
  /** Open items not yet Packed — what the Order is waiting on. */
  waitingOn: Sibling[];
}

export function readinessOf(siblings: Sibling[]): Readiness {
  const open = siblings.filter((s) => s.status !== "cancelled" && s.status !== "completed");
  const waitingOn = open.filter((s) => s.status !== "packed");
  return { ready: open.length > 0 && waitingOn.length === 0, packed: open.length - waitingOn.length, open: open.length, waitingOn };
}

/** The one-line hint under a packed row in Parcels. Counts first, names
 *  last: product names are long, and at 375px the row truncates — what
 *  must survive is "waiting" and how far along the Order is. */
export function readinessHint(r: Readiness): string {
  if (r.ready) return r.open > 1 ? `Order ready · ${r.packed} of ${r.open} packed` : "Order ready";
  const [first, ...rest] = r.waitingOn;
  return `Waiting · ${r.packed} of ${r.open} packed · ${first.productName}${rest.length ? ` +${rest.length}` : ""}`;
}
