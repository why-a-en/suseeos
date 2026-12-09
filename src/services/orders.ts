import { randomInt } from "node:crypto";
import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import { orderItemModifiers, orderItems, orders, products } from "@/db/schema";
import { isOrderSource, type OrderSource } from "@/lib/order-source";
import { resolveCombination } from "@/lib/combinations";
import { loadCombinationOverrides } from "./products";
import { READABLE_ALPHABET } from "./password";
import { ServiceError, type ServiceContext } from "./types";

// Order writes. No `next/*` imports — see ./types.ts and
// docs/ARCHITECTURE_ROADMAP.md §4.

// Unfinished orders pile up silently if there's no ceiling — a Support Agent
// who starts a new one every time a chat gets complicated and rarely circles
// back would otherwise accumulate an unbounded backlog, most of it abandoned
// rather than genuinely paused. Per user (createdBy), not per Organization:
// this is about one agent's own follow-up queue staying workable, not a
// shared org-wide cap.
export const MAX_OPEN_DRAFTS_PER_USER = 5;

// 6 characters from the same 29-character, misread-proof alphabet the
// temporary-password generator uses (services/password.ts) — this is read
// aloud and typed into chat messages the same way. 29^6 ≈ 594 million
// possible codes per Store: wide enough that collisions stay rare at any
// order volume this business will plausibly reach; see pickOrderNumber
// below for what happens on the rare one anyway.
const ORDER_NUMBER_LENGTH = 6;

function randomOrderNumber(): string {
  let out = "";
  for (let i = 0; i < ORDER_NUMBER_LENGTH; i++) out += READABLE_ALPHABET[randomInt(READABLE_ALPHABET.length)];
  return out;
}

/**
 * Draws a random order number and confirms no other Order in this Store
 * already has it, retrying on the (rare) collision.
 *
 * Check-then-insert, not the usual insert-and-catch-the-unique-violation:
 * this driver (Neon's serverless one, over `drizzle-orm/neon-serverless`)
 * doesn't support the SAVEPOINTs a caught violation would need to keep
 * retrying inside the same transaction — an uncaught one aborts it
 * outright. That leaves a theoretical TOCTOU race (two saves for the same
 * Store landing on the same code between this check and the insert
 * below), accepted rather than engineered around: at this business's
 * scale, two Support Agents saving orders in the same instant is already
 * rare, and the two landing on the same one of ~594 million codes rarer
 * still — if it ever happens, the insert's own unique index still refuses
 * it, and the save just fails with the ordinary "couldn't save" error the
 * caller already shows for any other failure.
 */
async function pickOrderNumber(ctx: ServiceContext): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = randomOrderNumber();
    const [clash] = await ctx.tx
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.organizationId, ctx.organizationId), eq(orders.orderNumber, candidate)))
      .limit(1);
    if (!clash) return candidate;
  }
  // Astronomically unlikely at this range — a bug (or a Store somehow
  // filling most of the range) is the only realistic way to get here.
  throw new ServiceError("Couldn't find a free order number — try again.");
}


export type SaveOrderInput = {
  /** Set when resuming a saved draft; omitted for a brand-new order. */
  orderId?: string;
  customerId: string;
  notes?: string;
  /** Where the request came in. Optional on a draft, required to place. */
  source?: OrderSource | null;
  items: { productId: string; modifierOptionIds: string[]; quantity: number }[];
  /** false leaves it as a draft; true stamps placed_at and releases it. */
  place: boolean;
};

/**
 * Creates an Order — or adds to one already started — and inserts any new
 * Order Items plus their modifier selections, in one transaction.
 *
 * The wizard holds the in-progress cart in client state and only commits
 * here, either as a draft (`place: false`, `placed_at` stays null and the
 * order sits in the list to resume) or placed (`place: true`, at which point
 * every new pending Item shows up in the Purchase Queue per PRD §7.1 step 5).
 * An abandoned wizard that was never saved leaves nothing behind.
 *
 * `place: true` with an empty cart is downgraded to a draft — a placed Order
 * with no items isn't a request anyone can act on, and losing the save
 * outright is worse than parking it. The returned `placed` reflects what
 * actually happened, so callers redirect (or not) accordingly.
 */
export async function saveOrder(
  ctx: ServiceContext,
  input: SaveOrderInput,
): Promise<{ orderId: string; placed: boolean }> {
  if (!input.customerId) throw new ServiceError("Missing customer.");

  // A placed Order is a real request the Supplier works from, so it has to
  // carry at least one item. A save that asks to place an empty cart isn't
  // rejected outright — it's kept as a draft, so the work stays there to
  // resume rather than vanishing. The wizard already blocks this path
  // (handleSave / the disabled Review button); this is the boundary a bug or
  // a future non-UI caller would actually hit.
  const place = input.place && input.items.length > 0;

  let id = input.orderId;
  const notes = input.notes?.trim() || null;
  // Validated here, not just typed: the action is reachable with any
  // payload, and Postgres would otherwise reject a bad value with an
  // opaque enum error mid-transaction.
  const source = input.source ?? null;
  if (source !== null && !isOrderSource(source)) throw new ServiceError("Unknown order source.");
  // A placed order is what gets counted by channel later, so it must say
  // where it came from. A draft may not know yet.
  if (place && source === null) throw new ServiceError("Pick where this order came from.");

  if (id) {
    // customerId is included here (not just on the insert branch below) so
    // resuming a draft and picking a different customer from the wizard's
    // Customer step — reachable via Items' "Previous" — actually sticks.
    await ctx.tx
      .update(orders)
      .set({ customerId: input.customerId, notes, source, ...(place ? { placedAt: new Date() } : {}) })
      .where(and(eq(orders.id, id), eq(orders.organizationId, ctx.organizationId)));

    // The wizard hands back the full pending set every save; reconcile by
    // replacing it. Only pending rows are cleared — a line the Supplier
    // has already bought isn't the composer's to reshape, and the resume
    // query never loaded it into the wizard in the first place. The FK
    // from order_item_modifiers cascades on this delete.
    await ctx.tx
      .delete(orderItems)
      .where(
        and(
          eq(orderItems.orderId, id),
          eq(orderItems.organizationId, ctx.organizationId),
          eq(orderItems.status, "to_buy"),
        ),
      );
  } else {
    // Only a brand-new order saved *as a draft* counts against the cap —
    // placing outright never creates a draft in the first place, and updating
    // an already-counted draft (the branch above) isn't starting a new one.
    // An empty place-attempt that fell back to a draft above counts too — it
    // is a new draft like any other.
    if (!place) {
      const openDrafts = await ctx.tx
        .select({ id: orders.id })
        .from(orders)
        .where(
          and(
            eq(orders.organizationId, ctx.organizationId),
            eq(orders.createdBy, ctx.userId),
            isNull(orders.placedAt),
          ),
        );

      if (openDrafts.length >= MAX_OPEN_DRAFTS_PER_USER) {
        throw new ServiceError(
          `You already have ${MAX_OPEN_DRAFTS_PER_USER} draft orders — finish or place one before starting another.`,
        );
      }
    }

    const orderNumber = await pickOrderNumber(ctx);
    const [order] = await ctx.tx
      .insert(orders)
      .values({
        organizationId: ctx.organizationId,
        customerId: input.customerId,
        orderNumber,
        notes,
        source,
        createdBy: ctx.userId,
        placedAt: place ? new Date() : null,
      })
      .returning({ id: orders.id });
    id = order.id;
  }

  if (input.items.length > 0) {
    // Each line's price is fixed here, from its Combination — not read live
    // later — so repricing a Product never rewrites an order already taken.
    const unitPrices = await priceLines(ctx, input.items);
    const insertedItems = await ctx.tx
      .insert(orderItems)
      .values(
        input.items.map((item, i) => ({
          organizationId: ctx.organizationId,
          orderId: id!,
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: unitPrices[i],
        })),
      )
      .returning({ id: orderItems.id });

    // NOTE: pairs each input item with the inserted row at the same index,
    // which assumes INSERT ... RETURNING hands rows back in the order they
    // were supplied. Postgres does in practice, but the SQL standard does not
    // promise it. Carried over unchanged from the Server Action this was
    // extracted from — worth making order-independent, but that is a
    // behaviour change and does not belong in a move.
    const modifierRows = input.items.flatMap((item, i) =>
      item.modifierOptionIds.map((modifierOptionId) => ({
        organizationId: ctx.organizationId,
        orderItemId: insertedItems[i].id,
        modifierOptionId,
      })),
    );

    if (modifierRows.length > 0) {
      await ctx.tx.insert(orderItemModifiers).values(modifierRows);
    }
  }

  return { orderId: id!, placed: place };
}

/**
 * The unit price of each line: its Combination's price, else the Product's
 * base price. Refuses a Combination that's switched off (not sold) — the
 * wizard doesn't offer one, so reaching here means the product changed
 * since the order was started.
 */
async function priceLines(ctx: ServiceContext, items: SaveOrderInput["items"]): Promise<(string | null)[]> {
  const productIds = [...new Set(items.map((i) => i.productId))];
  const rows = await ctx.tx
    .select({ id: products.id, name: products.name, price: products.price })
    .from(products)
    .where(and(eq(products.organizationId, ctx.organizationId), inArray(products.id, productIds)));
  const byId = new Map(rows.map((r) => [r.id, r]));
  const overrides = await loadCombinationOverrides(ctx.tx, productIds);

  return items.map((item) => {
    const product = byId.get(item.productId);
    if (!product) throw new ServiceError("One of these products no longer exists here.");
    const { price, isSold } = resolveCombination(product.price, overrides.get(item.productId), item.modifierOptionIds);
    if (!isSold) throw new ServiceError(`That ${product.name} combination isn't sold any more — remove it and pick another.`);
    return price;
  });
}

/** Statuses one item can be cancelled from here. Not Sent (it's gone) or
 *  Cancelled (already), and not Unsourced: Support cancels those from their
 *  inbox, after talking to the customer (ADR-0013). */
const CANCELLABLE = ["to_buy", "purchased", "received", "packed"] as const;

/**
 * Cancels one Order Item. A soft delete: the row stays, so the Order's notes,
 * the Customer's history and every stage timestamp still reference it — it
 * just drops out of every active view. See ADR-0001 for why Cancelled is
 * reachable from any stage except Sent. Throws if the item is no longer in a
 * cancellable status, rather than silently rewriting a Sent line.
 */
export async function cancelOrderItem(
  ctx: ServiceContext,
  input: { orderItemId: string; reason?: string | null },
): Promise<void> {
  const [row] = await ctx.tx
    .select({ status: orderItems.status })
    .from(orderItems)
    .where(and(eq(orderItems.id, input.orderItemId), eq(orderItems.organizationId, ctx.organizationId)))
    .for("update");
  if (!row) throw new ServiceError("That item no longer exists.");
  if (row.status === "unsourced") throw new ServiceError("This item is waiting for Support's decision. Cancel it from Unsourced.");
  if (!(CANCELLABLE as readonly string[]).includes(row.status)) {
    throw new ServiceError(
      row.status === "sent" ? "This item has already been sent, so it can't be cancelled." : "This item is already cancelled.",
    );
  }

  await ctx.tx
    .update(orderItems)
    .set({
      status: "cancelled",
      cancellationReason: input.reason?.trim() || null,
      cancelledAt: new Date(),
    })
    .where(eq(orderItems.id, input.orderItemId));
}

/**
 * Hard-deletes a draft order and its items (the FK from order_items — and
 * from order_item_modifiers below that — cascades). Only a draft, and only
 * one whose every item is still pending or already cancelled: once the
 * Supplier has bought against a line, the order is a real record and
 * dropping it silently would lose that. Placed orders are never deletable
 * here — cancel their items instead.
 */
export async function deleteDraft(
  ctx: ServiceContext,
  input: { orderId: string },
): Promise<void> {
  const [order] = await ctx.tx
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.id, input.orderId),
        eq(orders.organizationId, ctx.organizationId),
        isNull(orders.placedAt),
      ),
    )
    .limit(1);
  if (!order) throw new ServiceError("That draft doesn't exist here.");

  const [advanced] = await ctx.tx
    .select({ id: orderItems.id })
    .from(orderItems)
    .where(
      and(
        eq(orderItems.orderId, input.orderId),
        eq(orderItems.organizationId, ctx.organizationId),
        notInArray(orderItems.status, ["to_buy", "cancelled"]),
      ),
    )
    .limit(1);
  if (advanced) {
    throw new ServiceError("This draft has items the Supplier is already working on — it can't be deleted.");
  }

  await ctx.tx
    .delete(orders)
    .where(and(eq(orders.id, input.orderId), eq(orders.organizationId, ctx.organizationId)));
}
