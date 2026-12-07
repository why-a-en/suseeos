import { and, eq, inArray } from "drizzle-orm";
import { CANT_SOURCE_REASON, orderItemModifiers, orderItems } from "@/db/schema";
import { ServiceError, type ServiceContext } from "./types";

// Purchase Queue writes. No `next/*` imports — see ./types.ts.

/** What the Supplier does with the part of a line they couldn't buy. */
export type Shortfall = "keep" | "cant_source";

export type PurchaseLine = {
  orderItemId: string;
  /** How many of this line's quantity were actually bought: 0..quantity. */
  bought: number;
};

export type PurchaseResult = {
  /** Units moved to Purchased. */
  purchased: number;
  /** Units left Pending in the queue (shortfall "keep"). */
  kept: number;
  /** Units cancelled as can't source (shortfall "cant_source"). */
  cancelled: number;
};

/**
 * Records what a Supplier actually bought against a set of pending Order
 * Items — the confirm step behind "Mark purchased". Replaces marking whole
 * lines purchased, which could claim more than was bought whenever a
 * listing ran short (docs/adr/0009-partial-purchase-and-order-level-send.md).
 *
 * Per line:
 * - bought = quantity → the line moves to Purchased.
 * - bought = 0        → the line stays Pending, or is cancelled as can't
 *                       source, per `shortfall`.
 * - in between        → the line is split: this row keeps `bought` and
 *                       moves to Purchased (keeping its id, so anything
 *                       already pointing at it still does), and a new row
 *                       with the rest — same Order, Product, Modifier
 *                       Options and createdAt, so it keeps its place in
 *                       oldest-first order — stays Pending or is cancelled,
 *                       with split_from_id pointing back.
 *
 * All or nothing: if any line is no longer pending (someone else got there
 * first, or a double submit), nothing is written and the caller is told to
 * refresh, rather than half-applying a split computed against stale numbers.
 */
export async function recordPurchase(
  ctx: ServiceContext,
  input: { lines: PurchaseLine[]; shortfall: Shortfall },
): Promise<PurchaseResult> {
  const lines = input.lines;
  if (lines.length === 0) throw new ServiceError("Nothing to record.");
  if (new Set(lines.map((l) => l.orderItemId)).size !== lines.length) {
    throw new ServiceError("The same line was listed twice.");
  }

  const ids = lines.map((l) => l.orderItemId);
  const rows = await ctx.tx
    .select({
      id: orderItems.id,
      orderId: orderItems.orderId,
      productId: orderItems.productId,
      quantity: orderItems.quantity,
      unitPrice: orderItems.unitPrice,
      createdAt: orderItems.createdAt,
    })
    .from(orderItems)
    .where(
      and(
        eq(orderItems.organizationId, ctx.organizationId),
        inArray(orderItems.id, ids),
        eq(orderItems.status, "to_buy"),
      ),
    )
    .for("update");
  if (rows.length !== lines.length) {
    throw new ServiceError("Some of these items were already updated. Refresh and try again.");
  }
  const byId = new Map(rows.map((r) => [r.id, r]));

  for (const line of lines) {
    const row = byId.get(line.orderItemId)!;
    if (!Number.isInteger(line.bought) || line.bought < 0 || line.bought > row.quantity) {
      throw new ServiceError(`Bought must be between 0 and ${row.quantity}.`);
    }
  }

  const now = new Date();
  const result: PurchaseResult = { purchased: 0, kept: 0, cancelled: 0 };
  const cantSource = input.shortfall === "cant_source";
  const cancelFields = { status: "cancelled" as const, cancellationReason: CANT_SOURCE_REASON, cancelledAt: now };

  for (const line of lines) {
    const row = byId.get(line.orderItemId)!;
    const short = row.quantity - line.bought;
    result.purchased += line.bought;
    if (cantSource) result.cancelled += short;
    else result.kept += short;

    if (line.bought === 0) {
      if (cantSource) {
        await ctx.tx.update(orderItems).set(cancelFields).where(eq(orderItems.id, row.id));
      }
      continue;
    }

    await ctx.tx
      .update(orderItems)
      .set({ status: "purchased", purchasedAt: now, quantity: line.bought })
      .where(eq(orderItems.id, row.id));

    if (short === 0) continue;

    const [remainder] = await ctx.tx
      .insert(orderItems)
      .values({
        organizationId: ctx.organizationId,
        orderId: row.orderId,
        productId: row.productId,
        quantity: short,
        // Same line, same price — the remainder isn't a new sale.
        unitPrice: row.unitPrice,
        createdAt: row.createdAt,
        splitFromId: row.id,
        ...(cantSource ? cancelFields : { status: "to_buy" as const }),
      })
      .returning({ id: orderItems.id });

    const options = await ctx.tx
      .select({ modifierOptionId: orderItemModifiers.modifierOptionId })
      .from(orderItemModifiers)
      .where(eq(orderItemModifiers.orderItemId, row.id));
    if (options.length) {
      await ctx.tx.insert(orderItemModifiers).values(
        options.map((o) => ({
          organizationId: ctx.organizationId,
          orderItemId: remainder.id,
          modifierOptionId: o.modifierOptionId,
        })),
      );
    }
  }

  return result;
}

