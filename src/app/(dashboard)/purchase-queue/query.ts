import { asc, and, eq, gte, lte, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { orderItems, orders, products, productImages, customers, orderItemModifiers, modifierOptions } from "@/db/schema";
import type { DateWindow } from "@/lib/date-range";
import { loadSourceLinks } from "@/services/products";

export interface PurchaseLine {
  orderItemId: string;
  customer: string;
  selection?: string;
  qty: number;
  /** The pending remainder of a line the Supplier already bought part of. */
  short: boolean;
  /** Support's note when it sent this line back from Unsourced (ADR-0013). */
  retryNote: string | null;
}

export interface PurchaseGroup {
  productId: string;
  productName: string;
  /** Every place the Supplier can buy it, in the order the product lists them. */
  sourceLinks: { url: string; note: string | null }[];
  imageUrl?: string;
  /** Every photo, in the product's order — the buy sheet's gallery. */
  images: string[];
  totalQuantity: number;
  orderCount: number;
  /** Oldest first — the order the confirm step allocates stock in. */
  breakdown: PurchaseLine[];
}

/**
 * Pending Order Items grouped by Product — the Purchase Queue's cards, and
 * (with `productIds`) the cards picked into the record step. One query for
 * both so the record step can never show different lines, or a different
 * total, from the cards that were picked.
 *
 * Fetches individual rows (not a SQL GROUP BY) and groups them in JS: the
 * card has a per-customer breakdown, and the confirm step needs each line
 * to allocate against.
 *
 * The date window filters on when the Item was ordered, not the Order
 * header — the queue's unit of work is the Order Item, and an item added to
 * a draft days after its order was started is today's demand, not that
 * day's.
 */
export async function loadPurchaseGroups(
  tx: Db,
  organizationId: string,
  dateWindow: DateWindow,
  productIds?: string[],
): Promise<PurchaseGroup[]> {
  const rows = await tx
    .select({
      orderItemId: orderItems.id,
      productId: products.id,
      productName: products.name,
      orderId: orderItems.orderId,
      quantity: orderItems.quantity,
      splitFromId: orderItems.splitFromId,
      retryNote: orderItems.retryNote,
      customerName: customers.name,
    })
    .from(orderItems)
    .innerJoin(products, eq(products.id, orderItems.productId))
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(
      and(
        eq(orderItems.organizationId, organizationId),
        eq(orderItems.status, "to_buy"),
        ...(productIds ? [inArray(orderItems.productId, productIds)] : []),
        ...(dateWindow.from ? [gte(orderItems.createdAt, dateWindow.from)] : []),
        ...(dateWindow.to ? [lte(orderItems.createdAt, dateWindow.to)] : []),
      ),
    )
    .orderBy(asc(orderItems.createdAt), asc(orderItems.id));

  const foundProductIds = [...new Set(rows.map((r) => r.productId))];
  const orderItemIds = rows.map((r) => r.orderItemId);

  const [images, selections, linksByProduct] = await Promise.all([
    foundProductIds.length === 0
      ? []
      : tx
          .select({ productId: productImages.productId, url: productImages.url })
          .from(productImages)
          .where(inArray(productImages.productId, foundProductIds))
          .orderBy(asc(productImages.sortOrder)),
    orderItemIds.length === 0
      ? []
      : tx
          .select({ orderItemId: orderItemModifiers.orderItemId, value: modifierOptions.value })
          .from(orderItemModifiers)
          .innerJoin(modifierOptions, eq(modifierOptions.id, orderItemModifiers.modifierOptionId))
          .where(inArray(orderItemModifiers.orderItemId, orderItemIds)),
    loadSourceLinks(tx, foundProductIds),
  ]);

  const imagesByProduct = new Map<string, string[]>();
  for (const image of images) {
    const list = imagesByProduct.get(image.productId) ?? [];
    list.push(image.url);
    imagesByProduct.set(image.productId, list);
  }
  const selectionsByItem = new Map<string, string[]>();
  for (const s of selections) {
    const list = selectionsByItem.get(s.orderItemId) ?? [];
    list.push(s.value);
    selectionsByItem.set(s.orderItemId, list);
  }

  type Working = PurchaseGroup & { orderIdSet: Set<string> };
  const byProduct = new Map<string, Working>();
  for (const row of rows) {
    let group = byProduct.get(row.productId);
    if (!group) {
      group = {
        productId: row.productId,
        productName: row.productName,
        sourceLinks: linksByProduct.get(row.productId) ?? [],
        imageUrl: imagesByProduct.get(row.productId)?.[0],
        images: imagesByProduct.get(row.productId) ?? [],
        totalQuantity: 0,
        orderCount: 0,
        breakdown: [],
        orderIdSet: new Set(),
      };
      byProduct.set(row.productId, group);
    }
    group.totalQuantity += row.quantity;
    group.orderIdSet.add(row.orderId);
    group.breakdown.push({
      orderItemId: row.orderItemId,
      customer: row.customerName,
      selection: (selectionsByItem.get(row.orderItemId) ?? []).join(" / "),
      qty: row.quantity,
      short: row.splitFromId !== null,
      retryNote: row.retryNote,
    });
  }

  return Array.from(byProduct.values()).map(({ orderIdSet, ...g }) => ({ ...g, orderCount: orderIdSet.size }));
}

/** The date-window part of the queue's URL, carried to the confirm step and
 *  back so both show the same lines. */
export function windowQuery(params: { range?: string; from?: string; to?: string }): string {
  const q = new URLSearchParams();
  if (params.from) q.set("from", params.from);
  if (params.to) q.set("to", params.to);
  if (params.range && !params.from && !params.to) q.set("range", params.range);
  const s = q.toString();
  return s ? `?${s}` : "";
}
