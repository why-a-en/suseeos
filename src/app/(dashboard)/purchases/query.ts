import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  customers,
  modifierOptions,
  orderItemModifiers,
  orderItems,
  orders,
  products,
  purchasePhotos,
  purchases,
  users,
} from "@/db/schema";
import { toISODay, type DateWindow } from "@/lib/date-range";
import type { PurchasePlatform } from "@/services/purchasing";

export interface PurchaseSummary {
  id: string;
  purchasedOn: string;
  totalAmount: string;
  platform: PurchasePlatform | null;
  platformOrderRef: string | null;
  /** Invoice photos attached; 0 is what the list flags. */
  photoCount: number;
  buyerName: string | null;
  units: number;
  products: string[];
}

/**
 * Purchases, newest first, for the list. The date window filters on the
 * day the checkout happened (purchased_on), not when it was recorded.
 * Product names come along so the list can be searched by what was bought.
 */
export async function listPurchases(tx: Db, organizationId: string, dateWindow: DateWindow): Promise<PurchaseSummary[]> {
  const rows = await tx
    .select({
      id: purchases.id,
      purchasedOn: purchases.purchasedOn,
      totalAmount: purchases.totalAmount,
      platform: purchases.platform,
      platformOrderRef: purchases.platformOrderRef,
      buyerName: users.name,
    })
    .from(purchases)
    .leftJoin(users, eq(users.id, purchases.purchasedById))
    .where(
      and(
        eq(purchases.organizationId, organizationId),
        ...(dateWindow.from ? [gte(purchases.purchasedOn, toISODay(dateWindow.from))] : []),
        ...(dateWindow.to ? [lte(purchases.purchasedOn, toISODay(dateWindow.to))] : []),
      ),
    )
    .orderBy(desc(purchases.purchasedOn), desc(purchases.createdAt));

  const ids = rows.map((r) => r.id);
  const [lines, photoCounts] =
    ids.length === 0
      ? [[], []]
      : await Promise.all([
          tx
            .select({
              purchaseId: orderItems.purchaseId,
              productName: products.name,
              units: sql<number>`sum(${orderItems.quantity})::int`,
            })
            .from(orderItems)
            .innerJoin(products, eq(products.id, orderItems.productId))
            .where(and(eq(orderItems.organizationId, organizationId), inArray(orderItems.purchaseId, ids)))
            .groupBy(orderItems.purchaseId, products.name)
            .orderBy(asc(products.name)),
          tx
            .select({ purchaseId: purchasePhotos.purchaseId, count: sql<number>`count(*)::int` })
            .from(purchasePhotos)
            .where(and(eq(purchasePhotos.organizationId, organizationId), inArray(purchasePhotos.purchaseId, ids)))
            .groupBy(purchasePhotos.purchaseId),
        ]);
  const photoCountByPurchase = new Map(photoCounts.map((p) => [p.purchaseId, p.count]));

  const byPurchase = new Map<string, { units: number; products: string[] }>();
  for (const l of lines) {
    const entry = byPurchase.get(l.purchaseId!) ?? { units: 0, products: [] };
    entry.units += l.units;
    entry.products.push(l.productName);
    byPurchase.set(l.purchaseId!, entry);
  }

  return rows.map((r) => ({
    ...r,
    photoCount: photoCountByPurchase.get(r.id) ?? 0,
    units: byPurchase.get(r.id)?.units ?? 0,
    products: byPurchase.get(r.id)?.products ?? [],
  }));
}

export interface PurchaseItem {
  orderItemId: string;
  orderId: string;
  orderNumber: string;
  productName: string;
  customer: string;
  selection: string;
  quantity: number;
  status: (typeof orderItems.$inferSelect)["status"];
}

export interface PurchaseDetail {
  id: string;
  purchasedOn: string;
  totalAmount: string;
  platform: PurchasePlatform | null;
  platformOrderRef: string | null;
  photos: { id: string; url: string }[];
  buyerName: string | null;
  createdAt: Date;
  items: PurchaseItem[];
}

/** One Purchase with every Order Item it bought, or null if it isn't this
 *  Store's (RLS) or doesn't exist. */
export async function loadPurchase(tx: Db, organizationId: string, purchaseId: string): Promise<PurchaseDetail | null> {
  const [header] = await tx
    .select({
      id: purchases.id,
      purchasedOn: purchases.purchasedOn,
      totalAmount: purchases.totalAmount,
      platform: purchases.platform,
      platformOrderRef: purchases.platformOrderRef,
      buyerName: users.name,
      createdAt: purchases.createdAt,
    })
    .from(purchases)
    .leftJoin(users, eq(users.id, purchases.purchasedById))
    .where(and(eq(purchases.organizationId, organizationId), eq(purchases.id, purchaseId)));
  if (!header) return null;

  const rows = await tx
    .select({
      orderItemId: orderItems.id,
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      productName: products.name,
      customer: customers.name,
      quantity: orderItems.quantity,
      status: orderItems.status,
    })
    .from(orderItems)
    .innerJoin(products, eq(products.id, orderItems.productId))
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .where(and(eq(orderItems.organizationId, organizationId), eq(orderItems.purchaseId, purchaseId)))
    .orderBy(asc(products.name), asc(orderItems.createdAt));

  const ids = rows.map((r) => r.orderItemId);
  const selections =
    ids.length === 0
      ? []
      : await tx
          .select({ orderItemId: orderItemModifiers.orderItemId, value: modifierOptions.value })
          .from(orderItemModifiers)
          .innerJoin(modifierOptions, eq(modifierOptions.id, orderItemModifiers.modifierOptionId))
          .where(inArray(orderItemModifiers.orderItemId, ids));
  const selectionByItem = new Map<string, string[]>();
  for (const s of selections) {
    selectionByItem.set(s.orderItemId, [...(selectionByItem.get(s.orderItemId) ?? []), s.value]);
  }

  const photos = await tx
    .select({ id: purchasePhotos.id, url: purchasePhotos.url })
    .from(purchasePhotos)
    .where(and(eq(purchasePhotos.organizationId, organizationId), eq(purchasePhotos.purchaseId, purchaseId)))
    .orderBy(asc(purchasePhotos.sortOrder), asc(purchasePhotos.createdAt));

  return {
    ...header,
    photos,
    items: rows.map((r) => ({ ...r, selection: (selectionByItem.get(r.orderItemId) ?? []).join(" / ") })),
  };
}
