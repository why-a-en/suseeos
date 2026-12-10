import { and, eq, inArray } from "drizzle-orm";
import { CANT_SOURCE_REASON, orderItems } from "@/db/schema";
import { PICKABLE_REASONS, type UnsourcedReason } from "@/lib/unsourced";
import { splitOff } from "./split-line";
import { ServiceError, type ServiceContext } from "./types";

// What happens when an item can't be bought (docs/adr/0013-unsourced-and-buy-sheet.md).
// A Supplier hands it to Support as Unsourced; Support, who talks to the
// customer, either sends it back to the queue or cancels it. Nothing here is
// final until that cancel. No `next/*` imports — see ./types.ts.

export type { UnsourcedReason };

const MAX_NOTE = 500;

function cleanNote(note: string | null | undefined): string | null {
  const trimmed = note?.trim() || null;
  if (trimmed && trimmed.length > MAX_NOTE) throw new ServiceError(`Keep the note under ${MAX_NOTE} characters.`);
  return trimmed;
}

/** The columns that hand a row to Support. Shared with the record step's
 *  shortfall (services/purchasing.ts), so both say the same thing. */
export function unsourcedFields(ctx: ServiceContext, reason: UnsourcedReason, note: string | null, now: Date) {
  return {
    status: "unsourced" as const,
    unsourcedReason: reason,
    unsourcedNote: note,
    unsourcedAt: now,
    unsourcedById: ctx.userId,
  };
}

/** A line to hand over, and how many of it were bought and so stay. */
export type UnsourcedLine = { orderItemId: string; keep?: number };

/**
 * The buy sheet's "Can't source": hands the given To buy lines to Support.
 * A line bought in part (`keep`) is split: it keeps those units and stays
 * To buy until they're recorded, and the rest is handed over as a new line.
 * All or nothing, like recordPurchase: if any line has moved on (someone
 * bought it from another phone), nothing is written and the caller is told
 * to refresh. Returns the units and the lines now with Support, which is
 * what undoUnsourced takes.
 */
export async function markUnsourced(
  ctx: ServiceContext,
  input: { lines: UnsourcedLine[]; reason: UnsourcedReason; note?: string | null },
): Promise<{ units: number; orderItemIds: string[] }> {
  const keepById = new Map(input.lines.map((l) => [l.orderItemId, l.keep ?? 0]));
  const ids = [...keepById.keys()];
  if (ids.length === 0) throw new ServiceError("Nothing to hand over.");
  if (!(PICKABLE_REASONS as readonly string[]).includes(input.reason)) throw new ServiceError("Pick a reason.");
  const note = cleanNote(input.note);

  const rows = await ctx.tx
    .select({
      id: orderItems.id,
      orderId: orderItems.orderId,
      productId: orderItems.productId,
      quantity: orderItems.quantity,
      unitPrice: orderItems.unitPrice,
      retryNote: orderItems.retryNote,
      createdAt: orderItems.createdAt,
    })
    .from(orderItems)
    .where(and(eq(orderItems.organizationId, ctx.organizationId), inArray(orderItems.id, ids), eq(orderItems.status, "to_buy")))
    .for("update");
  // A `keep` that's no longer less than the line is the same thing: the line
  // changed after the Supplier's screen loaded.
  const stale = rows.some((r) => {
    const keep = keepById.get(r.id) ?? 0;
    return !Number.isInteger(keep) || keep < 0 || keep >= r.quantity;
  });
  if (rows.length !== ids.length || stale) {
    throw new ServiceError("Some of these items were already updated. Refresh and try again.");
  }

  const fields = unsourcedFields(ctx, input.reason, note, new Date());
  const whole = rows.filter((r) => !keepById.get(r.id)).map((r) => r.id);
  const orderItemIds = [...whole];
  let units = 0;

  if (whole.length) await ctx.tx.update(orderItems).set(fields).where(inArray(orderItems.id, whole));
  for (const row of rows) {
    const keep = keepById.get(row.id) ?? 0;
    units += row.quantity - keep;
    if (keep === 0) continue;
    await ctx.tx.update(orderItems).set({ quantity: keep }).where(eq(orderItems.id, row.id));
    orderItemIds.push(await splitOff(ctx, row, row.quantity - keep, fields));
  }
  return { units, orderItemIds };
}

async function lockUnsourced(ctx: ServiceContext, orderItemId: string) {
  const [row] = await ctx.tx
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(
      and(eq(orderItems.organizationId, ctx.organizationId), eq(orderItems.id, orderItemId), eq(orderItems.status, "unsourced")),
    )
    .for("update");
  if (!row) throw new ServiceError("Someone already decided on this item. Refresh to see what happened.");
}

/**
 * Support's "Try again": back to To buy, with a required note for the Supplier
 * ("customer is OK with Black instead"). The Unsourced fields stay, so the
 * Closed tab can still say why it was handed over.
 */
export async function retryUnsourced(ctx: ServiceContext, input: { orderItemId: string; note: string }): Promise<void> {
  const note = cleanNote(input.note);
  if (!note) throw new ServiceError("Add a note so the Supplier knows what to do differently.");
  await lockUnsourced(ctx, input.orderItemId);
  await ctx.tx
    .update(orderItems)
    .set({ status: "to_buy", retryNote: note, retriedAt: new Date() })
    .where(eq(orderItems.id, input.orderItemId));
}

/**
 * Support's "Cancel item": the customer has been told, so it's final.
 * Cancelled with CANT_SOURCE_REASON, the same as can't-source cancels from
 * before Unsourced existed.
 */
export async function cancelUnsourced(ctx: ServiceContext, input: { orderItemId: string }): Promise<void> {
  await lockUnsourced(ctx, input.orderItemId);
  await ctx.tx
    .update(orderItems)
    .set({ status: "cancelled", cancellationReason: CANT_SOURCE_REASON, cancelledAt: new Date() })
    .where(eq(orderItems.id, input.orderItemId));
}

/** How long the buy sheet's "Undo" stays possible after handing items over. */
const UNDO_WINDOW_MS = 2 * 60 * 1000;

/**
 * The buy sheet's "Undo" after a mis-tapped Can't source: puts the lines
 * back to To buy as if nothing happened. Only the person who handed them
 * over, only while Support hasn't decided yet, and only for a couple of
 * minutes — after that it's Support's to decide. Returns the lines undone.
 */
export async function undoUnsourced(ctx: ServiceContext, input: { orderItemIds: string[] }): Promise<number> {
  const ids = [...new Set(input.orderItemIds)];
  if (ids.length === 0) return 0;
  const cutoff = new Date(Date.now() - UNDO_WINDOW_MS);
  const rows = await ctx.tx
    .select({ id: orderItems.id, unsourcedAt: orderItems.unsourcedAt })
    .from(orderItems)
    .where(
      and(
        eq(orderItems.organizationId, ctx.organizationId),
        inArray(orderItems.id, ids),
        eq(orderItems.status, "unsourced"),
        eq(orderItems.unsourcedById, ctx.userId),
      ),
    )
    .for("update");
  const undoable = rows.filter((r) => r.unsourcedAt && r.unsourcedAt >= cutoff).map((r) => r.id);
  if (undoable.length !== ids.length) throw new ServiceError("Too late to undo — Support has it now.");
  await ctx.tx
    .update(orderItems)
    .set({ status: "to_buy", unsourcedReason: null, unsourcedNote: null, unsourcedAt: null, unsourcedById: null })
    .where(inArray(orderItems.id, undoable));
  return undoable.length;
}
