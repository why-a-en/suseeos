import { and, eq, inArray } from "drizzle-orm";
import { CANCEL_REST_REASON, orderItems, products } from "@/db/schema";
import type { Sibling, SiblingStatus } from "@/lib/order-readiness";
import { ServiceError, type AppRole, type ServiceContext } from "./types";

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

/**
 * Who works Parcels: the people who pack and send (Support Agents) and
 * Admins, whose access is a superset. A Supplier buys; they never receive,
 * pack, send or cancel a line. Checked by the actions, which know the role.
 */
export function canWorkParcels(role: AppRole): boolean {
  return role === "admin" || role === "support_agent";
}

/** One step forward for a single item, only from the status it must be in.
 *  Locks the row so two taps (or two people) can't both move it. */
async function advanceItem(
  ctx: ServiceContext,
  orderItemId: string,
  step: { from: "purchased" | "received"; to: "received" | "packed"; stamp: "receivedAt" | "packedAt"; wrongStatus: string },
): Promise<void> {
  const [row] = await ctx.tx
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(and(eq(orderItems.organizationId, ctx.organizationId), eq(orderItems.id, orderItemId), eq(orderItems.status, step.from)))
    .for("update");
  if (!row) throw new ServiceError(step.wrongStatus);
  await ctx.tx
    .update(orderItems)
    .set({ status: step.to, [step.stamp]: new Date() })
    .where(eq(orderItems.id, orderItemId));
}

/** "Mark received": the item has physically arrived. Only from Purchased. */
export async function markReceived(ctx: ServiceContext, input: { orderItemId: string }): Promise<void> {
  await advanceItem(ctx, input.orderItemId, {
    from: "purchased",
    to: "received",
    stamp: "receivedAt",
    wrongStatus: "This item isn't waiting to arrive any more. Refresh to see where it is.",
  });
}

/** "Mark packed": boxed and ready to send. Only from Received. */
export async function markPacked(ctx: ServiceContext, input: { orderItemId: string }): Promise<void> {
  await advanceItem(ctx, input.orderItemId, {
    from: "received",
    to: "packed",
    stamp: "packedAt",
    wrongStatus: "This item isn't waiting to be packed any more. Refresh to see where it is.",
  });
}
