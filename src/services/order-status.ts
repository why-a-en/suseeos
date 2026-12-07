import { and, eq, exists, inArray, isNotNull, isNull, not, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { CANCEL_ORDER_REASON, orderItems, orders } from "@/db/schema";
import { OPEN_ITEM_STATUSES, type OrderStatus } from "@/lib/order-status";
import { ServiceError, type ServiceContext } from "./types";

// The Order's derived status as SQL, and the "Cancel order" write. No
// `next/*` imports — see ./types.ts. See docs/adr/0010-order-status.md.

function itemsWhere(tx: Db, condition: SQL) {
  return exists(
    tx
      .select({ one: sql`1` })
      .from(orderItems)
      .where(and(eq(orderItems.orderId, orders.id), condition)),
  );
}

/**
 * A WHERE condition on `orders` matching one derived status — the SQL twin
 * of orderStatusOf() in src/lib/order-status.ts, so the Order log can filter
 * and page by status in the database rather than over a fetched page.
 */
export function orderStatusWhere(tx: Db, status: OrderStatus): SQL {
  if (status === "draft") return isNull(orders.placedAt);
  const open = itemsWhere(tx, inArray(orderItems.status, [...OPEN_ITEM_STATUSES]));
  const sent = itemsWhere(tx, eq(orderItems.status, "sent"));
  if (status === "pending") return and(isNotNull(orders.placedAt), open)!;
  if (status === "completed") return and(isNotNull(orders.placedAt), not(open), sent)!;
  return and(isNotNull(orders.placedAt), not(open), not(sent))!;
}

/**
 * "Cancel order": cancels every item on one placed Order that's still in
 * progress (To buy through Packed). Items already Sent are left alone, so
 * the Order ends Completed if anything went out and Cancelled if nothing
 * did. A shortcut for cancelling each item by hand — no new state. Returns
 * how many items were cancelled.
 */
export async function cancelOrder(ctx: ServiceContext, input: { orderId: string }): Promise<number> {
  const [order] = await ctx.tx
    .select({ placedAt: orders.placedAt })
    .from(orders)
    .where(and(eq(orders.id, input.orderId), eq(orders.organizationId, ctx.organizationId)))
    .limit(1);
  if (!order) throw new ServiceError("That order doesn't exist here.");
  if (!order.placedAt) throw new ServiceError("A draft isn't placed yet — delete it instead.");

  const cancelled = await ctx.tx
    .update(orderItems)
    .set({ status: "cancelled", cancellationReason: CANCEL_ORDER_REASON, cancelledAt: new Date() })
    .where(
      and(
        eq(orderItems.organizationId, ctx.organizationId),
        eq(orderItems.orderId, input.orderId),
        inArray(orderItems.status, [...OPEN_ITEM_STATUSES]),
      ),
    )
    .returning({ id: orderItems.id });
  if (cancelled.length === 0) throw new ServiceError("Nothing on this order is still in progress.");
  return cancelled.length;
}
