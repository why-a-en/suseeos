import { and, asc, desc, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  CANT_SOURCE_REASON,
  customers,
  modifierOptions,
  orderItemModifiers,
  orderItems,
  orders,
  productImages,
  products,
  users,
} from "@/db/schema";
import type { ItemStatus } from "@/lib/item-status";
import type { UnsourcedReason } from "@/lib/unsourced";

export type UnsourcedTab = "open" | "closed";

export function parseUnsourcedTab(value: unknown): UnsourcedTab {
  return value === "closed" ? "closed" : "open";
}

export interface UnsourcedItem {
  id: string;
  orderId: string;
  orderNumber: string;
  productName: string;
  customerId: string;
  imageUrl?: string;
  quantity: number;
  selection: string;
  customerName: string;
  customerPhone: string;
  status: ItemStatus;
  reason: UnsourcedReason | null;
  note: string | null;
  unsourcedAt: Date | null;
  unsourcedBy: string | null;
  retryNote: string | null;
  retriedAt: Date | null;
  cancelledAt: Date | null;
}

const CLOSED_LIMIT = 100;

/** "Need to follow up": everything Unsourced right now. "Closed": what Support
 *  already decided, plus can't-source cancels from before Unsourced existed
 *  (ADR-0013), newest first. */
function tabWhere(tab: UnsourcedTab) {
  if (tab === "open") return eq(orderItems.status, "unsourced");
  return or(
    and(isNotNull(orderItems.unsourcedAt), ne(orderItems.status, "unsourced")),
    and(eq(orderItems.status, "cancelled"), eq(orderItems.cancellationReason, CANT_SOURCE_REASON)),
  );
}

async function load(tx: Db, organizationId: string, where: ReturnType<typeof and>, order: "oldest" | "newest", limit?: number) {
  const base = tx
    .select({
      id: orderItems.id,
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      productId: products.id,
      productName: products.name,
      quantity: orderItems.quantity,
      customerId: customers.id,
      customerName: customers.name,
      customerPhone: customers.phone,
      status: orderItems.status,
      reason: orderItems.unsourcedReason,
      note: orderItems.unsourcedNote,
      unsourcedAt: orderItems.unsourcedAt,
      unsourcedBy: users.name,
      retryNote: orderItems.retryNote,
      retriedAt: orderItems.retriedAt,
      cancelledAt: orderItems.cancelledAt,
    })
    .from(orderItems)
    .innerJoin(products, eq(products.id, orderItems.productId))
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .leftJoin(users, eq(users.id, orderItems.unsourcedById))
    .where(and(eq(orderItems.organizationId, organizationId), where))
    .orderBy(
      order === "oldest"
        ? asc(orderItems.unsourcedAt)
        : desc(sql`coalesce(${orderItems.cancelledAt}, ${orderItems.retriedAt}, ${orderItems.unsourcedAt})`),
      asc(orderItems.id),
    );
  const rows = limit ? await base.limit(limit) : await base;

  const productIds = [...new Set(rows.map((r) => r.productId))];
  const itemIds = rows.map((r) => r.id);
  const [images, selections] = await Promise.all([
    productIds.length === 0
      ? []
      : tx
          .select({ productId: productImages.productId, url: productImages.url })
          .from(productImages)
          .where(inArray(productImages.productId, productIds))
          .orderBy(asc(productImages.sortOrder)),
    itemIds.length === 0
      ? []
      : tx
          .select({ orderItemId: orderItemModifiers.orderItemId, value: modifierOptions.value })
          .from(orderItemModifiers)
          .innerJoin(modifierOptions, eq(modifierOptions.id, orderItemModifiers.modifierOptionId))
          .where(inArray(orderItemModifiers.orderItemId, itemIds)),
  ]);
  const imageByProduct = new Map<string, string>();
  for (const i of images) if (!imageByProduct.has(i.productId)) imageByProduct.set(i.productId, i.url);
  const selectionByItem = new Map<string, string[]>();
  for (const s of selections) selectionByItem.set(s.orderItemId, [...(selectionByItem.get(s.orderItemId) ?? []), s.value]);

  return rows.map(({ productId, ...r }): UnsourcedItem => ({
    ...r,
    imageUrl: imageByProduct.get(productId),
    selection: (selectionByItem.get(r.id) ?? []).join(" / "),
  }));
}

export async function loadUnsourcedList(tx: Db, organizationId: string, tab: UnsourcedTab) {
  const [items, [{ open }]] = await Promise.all([
    load(tx, organizationId, tabWhere(tab), tab === "open" ? "oldest" : "newest", tab === "closed" ? CLOSED_LIMIT : undefined),
    tx
      .select({ open: sql<number>`count(distinct ${orders.customerId})::int` })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(eq(orderItems.organizationId, organizationId), eq(orderItems.status, "unsourced"))),
  ]);
  return { items, customerCount: open };
}

export interface OrderSibling {
  id: string;
  status: ItemStatus;
  quantity: number;
  productName: string;
}

/** Everything one customer can't get, oldest first, and what's still on its
 *  way on the same Orders, so Support can say so on the phone. */
export async function loadFollowUp(tx: Db, organizationId: string, customerId: string) {
  const items = await load(tx, organizationId, and(eq(orderItems.status, "unsourced"), eq(customers.id, customerId)), "oldest");
  const orderIds = [...new Set(items.map((i) => i.orderId))];
  const stillComing: OrderSibling[] =
    orderIds.length === 0
      ? []
      : await tx
          .select({ id: orderItems.id, status: orderItems.status, quantity: orderItems.quantity, productName: products.name })
          .from(orderItems)
          .innerJoin(products, eq(products.id, orderItems.productId))
          .where(
            and(
              eq(orderItems.organizationId, organizationId),
              inArray(orderItems.orderId, orderIds),
              inArray(orderItems.status, ["to_buy", "purchased", "received", "packed"]),
            ),
          )
          .orderBy(asc(orderItems.createdAt));
  return { items, stillComing };
}

export async function loadUnsourcedItem(tx: Db, organizationId: string, itemId: string) {
  const [item] = await load(tx, organizationId, eq(orderItems.id, itemId), "oldest");
  if (!item) return null;

  // The rest of the customer's Order, so Support can say on the phone what
  // else is coming ("the case is already bought, only the bag is missing").
  const siblings = await tx
    .select({ id: orderItems.id, status: orderItems.status, quantity: orderItems.quantity, productName: products.name })
    .from(orderItems)
    .innerJoin(products, eq(products.id, orderItems.productId))
    .where(and(eq(orderItems.organizationId, organizationId), eq(orderItems.orderId, item.orderId), ne(orderItems.id, item.id)))
    .orderBy(asc(orderItems.createdAt));
  return { item, siblings };
}
