import { and, eq, inArray } from "drizzle-orm";
import { CANCEL_REST_REASON, orderItems, products } from "@/db/schema";
import type { Sibling, SiblingStatus } from "@/lib/order-readiness";
import { ServiceError, type ServiceContext } from "./types";

// Parcels' Order-level writes and reads. No `next/*` imports — see ./types.ts.
// See docs/adr/0009-partial-purchase-and-order-level-send.md.

/** Every Order Item of the given Orders, keyed by Order — what readiness is
 *  computed from. */
export async function loadSiblings(ctx: ServiceContext, orderIds: string[]): Promise<Map<string, Sibling[]>> {
  const byOrder = new Map<string, Sibling[]>();
  if (orderIds.length === 0) return byOrder;
  const rows = await ctx.tx
    .select({
      id: orderItems.id,
      orderId: orderItems.orderId,
      status: orderItems.status,
      quantity: orderItems.quantity,
      splitFromId: orderItems.splitFromId,
      productName: products.name,
    })
    .from(orderItems)
    .innerJoin(products, eq(products.id, orderItems.productId))
    .where(and(eq(orderItems.organizationId, ctx.organizationId), inArray(orderItems.orderId, [...new Set(orderIds)])))
    .orderBy(orderItems.createdAt, orderItems.id);
  for (const r of rows) {
    const list = byOrder.get(r.orderId) ?? [];
    list.push({
      id: r.id,
      status: r.status as SiblingStatus,
      productName: r.productName,
      quantity: r.quantity,
      short: r.splitFromId !== null,
    });
    byOrder.set(r.orderId, list);
  }
  return byOrder;
}

/**
 * Sends an Order's packed items: every Packed item on it moves to Sent.
 * Behind both "Send order" (everything open is packed) and "Send what's
 * here" (some isn't — those stay where they are and go out later as their
 * own parcel). Same write either way; the label is the parcel page's
 * business. Returns how many items were sent.
 */
export async function sendPackedItems(ctx: ServiceContext, input: { orderId: string }): Promise<number> {
  const sent = await ctx.tx
    .update(orderItems)
    .set({ status: "sent", sentAt: new Date() })
    .where(
      and(
        eq(orderItems.organizationId, ctx.organizationId),
        eq(orderItems.orderId, input.orderId),
        eq(orderItems.status, "packed"),
      ),
    )
    .returning({ id: orderItems.id });
  if (sent.length === 0) throw new ServiceError("Nothing on this order is packed. Refresh and try again.");
  return sent.length;
}

/**
 * "Cancel the rest": gives up on every item of an Order that isn't Packed
 * yet (To buy, Unsourced, Purchased or Received), so its packed items can be sent as
 * the whole Order. Cancelled with CANCEL_REST_REASON, so it's clear later
 * why. Returns how many items were cancelled.
 */
export async function cancelRest(ctx: ServiceContext, input: { orderId: string }): Promise<number> {
  const cancelled = await ctx.tx
    .update(orderItems)
    .set({ status: "cancelled", cancellationReason: CANCEL_REST_REASON, cancelledAt: new Date() })
    .where(
      and(
        eq(orderItems.organizationId, ctx.organizationId),
        eq(orderItems.orderId, input.orderId),
        inArray(orderItems.status, ["to_buy", "unsourced", "purchased", "received"]),
      ),
    )
    .returning({ id: orderItems.id });
  if (cancelled.length === 0) throw new ServiceError("Nothing on this order is still waiting. Refresh and try again.");
  return cancelled.length;
}
