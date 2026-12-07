import { and, eq, inArray } from "drizzle-orm";
import { orderItemModifiers, orderItems, purchasePhotos, purchases, purchasePlatformEnum } from "@/db/schema";
import { unsourcedFields } from "./sourcing";
import { ServiceError, type ServiceContext } from "./types";

// Purchase Queue writes. No `next/*` imports — see ./types.ts.

/** What the Supplier does with the part of a line they couldn't buy: keep
 *  it To buy, or hand it to Support as Unsourced (ADR-0013). */
export type Shortfall = "keep" | "cant_source";

export type PurchaseLine = {
  orderItemId: string;
  /** How many of this line's quantity were actually bought: 0..quantity. */
  bought: number;
};

export type PurchasePlatform = (typeof purchasePlatformEnum.enumValues)[number];

/** The checkout itself, as the Supplier enters it. No platform: ADR-0013
 *  stopped asking, since where something was bought is often unclear. — see `purchases` in
 *  db/schema.ts and docs/adr/0011-purchase-records.md. */
export type PurchaseDetails = {
  /** Calendar day, YYYY-MM-DD. */
  purchasedOn: string;
  /** What was paid, in THB (the Supplier pays in baht). A string as typed ("84,500" is fine). */
  totalAmount: string;
  platformOrderRef?: string | null;
  /** Public URLs of the uploaded invoice photos, in order. Optional — they
   *  can be added later. On an edit this is the full set to keep. */
  photoUrls?: string[];
};

export type PurchaseResult = {
  /** Units moved to Purchased. */
  purchased: number;
  /** Units left Pending in the queue (shortfall "keep"). */
  kept: number;
  /** Units handed to Support as Unsourced (shortfall "cant_source"). */
  unsourced: number;
  /** The Purchase created for the bought units; null when nothing was bought. */
  purchaseId: string | null;
};

const MAX_TOTAL = 9_999_999_999.99; // numeric(12, 2)
const MAX_PHOTOS = 10;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Checks and normalises what the Supplier typed. Throws a ServiceError
 * naming the first field that's wrong, so the form can show it as is.
 */
export function normalizePurchaseDetails(details: PurchaseDetails, today: Date = new Date()) {
  const total = Number(String(details.totalAmount ?? "").replace(/[,\s]/g, ""));
  if (!Number.isFinite(total) || total <= 0) throw new ServiceError("Enter the total you paid.");
  if (total > MAX_TOTAL) throw new ServiceError("That total is too large.");

  const day = details.purchasedOn;
  const parsed = ISO_DAY.test(day ?? "") ? new Date(`${day}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new ServiceError("Pick the day you bought it.");
  }
  // A day of slack: the Supplier's calendar (Bangkok) can be ahead of the
  // server's.
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (day > tomorrow) throw new ServiceError("The purchase date can't be in the future.");

  const ref = details.platformOrderRef?.trim() || null;
  if (ref && ref.length > 100) throw new ServiceError("That order number is too long.");

  const photoUrls = (details.photoUrls ?? []).map((u) => u.trim()).filter(Boolean);
  if (photoUrls.length > MAX_PHOTOS) throw new ServiceError(`At most ${MAX_PHOTOS} invoice photos.`);
  if (photoUrls.some((u) => !/^https:\/\//.test(u))) throw new ServiceError("An invoice photo didn't upload properly.");

  return {
    header: {
      purchasedOn: day,
      totalAmount: total.toFixed(2),
      platformOrderRef: ref,
    },
    photoUrls,
  };
}

async function insertPhotos(ctx: ServiceContext, purchaseId: string, urls: string[]) {
  if (urls.length === 0) return;
  await ctx.tx
    .insert(purchasePhotos)
    .values(urls.map((url, i) => ({ organizationId: ctx.organizationId, purchaseId, url, sortOrder: i })));
}

/**
 * Edits a Purchase's details after the fact — mostly to add the invoice
 * photos once they turn up, or fix a mistyped total. `photoUrls` is the
 * whole set to keep, in order: photos left out are removed. The lines it
 * bought are not editable here: those moved on through receiving and
 * packing.
 */
export async function updatePurchase(ctx: ServiceContext, purchaseId: string, details: PurchaseDetails): Promise<void> {
  const { header, photoUrls } = normalizePurchaseDetails(details);
  const updated = await ctx.tx
    .update(purchases)
    .set({ ...header, updatedAt: new Date() })
    .where(and(eq(purchases.organizationId, ctx.organizationId), eq(purchases.id, purchaseId)))
    .returning({ id: purchases.id });
  if (updated.length === 0) throw new ServiceError("That purchase no longer exists.");

  await ctx.tx
    .delete(purchasePhotos)
    .where(and(eq(purchasePhotos.organizationId, ctx.organizationId), eq(purchasePhotos.purchaseId, purchaseId)));
  await insertPhotos(ctx, purchaseId, photoUrls);
}

/**
 * Records what a Supplier actually bought against a set of pending Order
 * Items — the confirm step behind "Mark purchased". Replaces marking whole
 * lines purchased, which could claim more than was bought whenever a
 * listing ran short (docs/adr/0009-partial-purchase-and-order-level-send.md).
 *
 * Per line:
 * - bought = quantity → the line moves to Purchased.
 * - bought = 0        → the line stays To buy, or is handed to Support as
 *                       Unsourced ("Couldn't get enough"), per `shortfall`.
 * - in between        → the line is split: this row keeps `bought` and
 *                       moves to Purchased (keeping its id, so anything
 *                       already pointing at it still does), and a new row
 *                       with the rest — same Order, Product, Modifier
 *                       Options and createdAt, so it keeps its place in
 *                       oldest-first order — stays To buy (keeping any
 *                       retry note from Support) or goes to Unsourced,
 *                       with split_from_id pointing back.
 *
 * The bought units are recorded against one new Purchase (`details`:
 * total, day, platform, invoice) — one real checkout, which may span
 * several Products. Required whenever anything was bought; ignored when
 * nothing was (a pure can't-source has no checkout to record).
 *
 * All or nothing: if any line is no longer pending (someone else got there
 * first, or a double submit), nothing is written and the caller is told to
 * refresh, rather than half-applying a split computed against stale numbers.
 */
export async function recordPurchase(
  ctx: ServiceContext,
  input: { lines: PurchaseLine[]; shortfall: Shortfall; details?: PurchaseDetails | null },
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
      retryNote: orderItems.retryNote,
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

  const boughtAny = lines.some((l) => l.bought > 0);
  let purchaseId: string | null = null;
  if (boughtAny) {
    if (!input.details) throw new ServiceError("Enter the purchase details.");
    const { header, photoUrls } = normalizePurchaseDetails(input.details);
    const [purchase] = await ctx.tx
      .insert(purchases)
      .values({ organizationId: ctx.organizationId, purchasedById: ctx.userId, ...header })
      .returning({ id: purchases.id });
    purchaseId = purchase.id;
    await insertPhotos(ctx, purchaseId, photoUrls);
  }

  const now = new Date();
  const result: PurchaseResult = { purchased: 0, kept: 0, unsourced: 0, purchaseId };
  const cantSource = input.shortfall === "cant_source";
  const handOver = unsourcedFields(ctx, "short", null, now);

  for (const line of lines) {
    const row = byId.get(line.orderItemId)!;
    const short = row.quantity - line.bought;
    result.purchased += line.bought;
    if (cantSource) result.unsourced += short;
    else result.kept += short;

    if (line.bought === 0) {
      if (cantSource) {
        await ctx.tx.update(orderItems).set(handOver).where(eq(orderItems.id, row.id));
      }
      continue;
    }

    await ctx.tx
      .update(orderItems)
      .set({ status: "purchased", purchasedAt: now, quantity: line.bought, purchaseId })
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
        ...(cantSource ? handOver : { status: "to_buy" as const, retryNote: row.retryNote }),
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

