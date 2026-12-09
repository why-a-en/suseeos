import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import { CANCEL_ORDER_REASON, customers, orderItemModifiers, orderItems, orders, organizations, products, users } from "@/db/schema";
import { saveOrder } from "@/services/orders";
import { cancelOrder, orderStatusWhere } from "@/services/order-status";
import { ServiceError, type ServiceContext } from "@/services/types";
import { orderProgress, orderStatusOf, type OrderStatus } from "@/lib/order-status";
import type { ItemStatus } from "@/lib/item-status";

const TAG = `order-status-${Date.now()}`;

let orgId: string;
let otherOrgId: string;
let userId: string;
let customerId: string;
let productId: string;

function asOrg<T>(org: string, fn: (ctx: ServiceContext) => Promise<T>) {
  return withOrganizationScope(org, (tx) => fn({ organizationId: org, userId, tx }));
}

/** An order with one line per status (line i has quantity i + 1). */
async function orderWith(statuses: ItemStatus[], place = true): Promise<string> {
  const { orderId } = await asOrg(orgId, (ctx) =>
    saveOrder(ctx, {
        source: "facebook",
      customerId,
      place,
      items: statuses.map((_, i) => ({ productId, modifierOptionIds: [], quantity: i + 1 })),
    }),
  );
  await asOrg(orgId, async ({ tx }) => {
    const rows = await tx.select({ id: orderItems.id, quantity: orderItems.quantity }).from(orderItems).where(eq(orderItems.orderId, orderId));
    for (const row of rows) {
      await tx.update(orderItems).set({ status: statuses[row.quantity - 1] }).where(eq(orderItems.id, row.id));
    }
  });
  return orderId;
}

async function statusInSql(orderId: string): Promise<OrderStatus[]> {
  const matches: OrderStatus[] = [];
  for (const status of ["draft", "pending", "completed", "cancelled"] as const) {
    const [hit] = await asOrg(orgId, ({ tx }) =>
      tx.select({ id: orders.id }).from(orders).where(and(eq(orders.id, orderId), orderStatusWhere(tx, status))),
    );
    if (hit) matches.push(status);
  }
  return matches;
}

beforeAll(async () => {
  const [org] = await db.insert(organizations).values({ name: `${TAG}-org`, slug: `${TAG}-org` }).returning({ id: organizations.id });
  const [other] = await db.insert(organizations).values({ name: `${TAG}-other`, slug: `${TAG}-other` }).returning({ id: organizations.id });
  orgId = org.id;
  otherOrgId = other.id;
  const [user] = await db.insert(users).values({ name: `${TAG} agent`, email: `${TAG}@order-status.test` }).returning({ id: users.id });
  userId = user.id;
  await asOrg(orgId, async ({ tx }) => {
    const [customer] = await tx
      .insert(customers)
      .values({ organizationId: orgId, name: `${TAG}-customer`, phone: "0900000000" })
      .returning({ id: customers.id });
    customerId = customer.id;
    const [product] = await tx
      .insert(products)
      .values({ organizationId: orgId, name: `${TAG}-product`, description: "fixture", createdBy: userId })
      .returning({ id: products.id });
    productId = product.id;
  });
});

afterAll(async () => {
  for (const org of [orgId, otherOrgId]) {
    await withOrganizationScope(org, async (tx) => {
      const owned = await tx.select({ id: orders.id }).from(orders).where(eq(orders.organizationId, org));
      const orderIds = owned.map((o) => o.id);
      if (orderIds.length > 0) {
        const items = await tx.select({ id: orderItems.id }).from(orderItems).where(inArray(orderItems.orderId, orderIds));
        const itemIds = items.map((i) => i.id);
        if (itemIds.length > 0) {
          await tx.delete(orderItemModifiers).where(inArray(orderItemModifiers.orderItemId, itemIds));
          await tx.delete(orderItems).where(inArray(orderItems.id, itemIds));
        }
        await tx.delete(orders).where(inArray(orders.id, orderIds));
      }
      await tx.delete(products).where(eq(products.organizationId, org));
      await tx.delete(customers).where(eq(customers.organizationId, org));
    });
  }
  await db.delete(users).where(eq(users.id, userId));
  await db.delete(organizations).where(inArray(organizations.id, [orgId, otherOrgId]));
});

const items = (...s: ItemStatus[]) => s.map((status) => ({ status }));

describe("orderStatusOf", () => {
  it("is Draft until placed, whatever the items say", () => {
    expect(orderStatusOf(false, items("sent"))).toBe("draft");
  });
  it("is Pending while anything is in progress, even after some went out", () => {
    expect(orderStatusOf(true, items("to_buy"))).toBe("pending");
    expect(orderStatusOf(true, items("sent", "packed", "cancelled"))).toBe("pending");
  });
  it("is Completed once nothing is in progress and something was sent", () => {
    expect(orderStatusOf(true, items("sent", "sent"))).toBe("completed");
    expect(orderStatusOf(true, items("sent", "cancelled"))).toBe("completed");
  });
  it("is Cancelled when every item was cancelled", () => {
    expect(orderStatusOf(true, items("cancelled", "cancelled"))).toBe("cancelled");
  });
});

describe("orderProgress", () => {
  it("counts sent items out of those not cancelled", () => {
    expect(orderProgress(items("sent", "purchased", "to_buy", "cancelled"))).toBe("1 of 3 sent");
    expect(orderProgress(items("cancelled"))).toBeNull();
  });
});

describe("orderStatusWhere", () => {
  it("matches exactly the status orderStatusOf derives, for every shape", async () => {
    const cases: { statuses: ItemStatus[]; place?: boolean; expected: OrderStatus }[] = [
      { statuses: ["to_buy"], place: false, expected: "draft" },
      { statuses: ["to_buy", "purchased"], expected: "pending" },
      { statuses: ["unsourced", "sent"], expected: "pending" },
      { statuses: ["sent", "packed"], expected: "pending" },
      { statuses: ["sent", "sent"], expected: "completed" },
      { statuses: ["sent", "cancelled"], expected: "completed" },
      { statuses: ["cancelled", "cancelled"], expected: "cancelled" },
    ];
    for (const c of cases) {
      const id = await orderWith(c.statuses, c.place ?? true);
      expect(orderStatusOf(c.place ?? true, items(...c.statuses))).toBe(c.expected);
      expect(await statusInSql(id)).toEqual([c.expected]);
    }
  });
});

describe("cancelOrder", () => {
  it("cancels everything in progress and leaves sent items alone", async () => {
    const id = await orderWith(["sent", "to_buy", "purchased", "packed"]);
    const n = await asOrg(orgId, (ctx) => cancelOrder(ctx, { orderId: id }));
    expect(n).toBe(3);
    const rows = await asOrg(orgId, ({ tx }) =>
      tx.select({ q: orderItems.quantity, status: orderItems.status, reason: orderItems.cancellationReason }).from(orderItems).where(eq(orderItems.orderId, id)),
    );
    rows.sort((a, b) => a.q - b.q);
    expect(rows.map((r) => r.status)).toEqual(["sent", "cancelled", "cancelled", "cancelled"]);
    expect(rows[1].reason).toBe(CANCEL_ORDER_REASON);
    expect(await statusInSql(id)).toEqual(["completed"]);
  });

  it("makes an order with nothing sent Cancelled", async () => {
    const id = await orderWith(["to_buy", "received"]);
    await asOrg(orgId, (ctx) => cancelOrder(ctx, { orderId: id }));
    expect(await statusInSql(id)).toEqual(["cancelled"]);
  });

  it("refuses a draft, a finished order, and another Store's order", async () => {
    const draft = await orderWith(["to_buy"], false);
    await expect(asOrg(orgId, (ctx) => cancelOrder(ctx, { orderId: draft }))).rejects.toThrow(ServiceError);
    const done = await orderWith(["sent"]);
    await expect(asOrg(orgId, (ctx) => cancelOrder(ctx, { orderId: done }))).rejects.toThrow(ServiceError);
    const mine = await orderWith(["to_buy"]);
    await expect(asOrg(otherOrgId, (ctx) => cancelOrder(ctx, { orderId: mine }))).rejects.toThrow(ServiceError);
    expect(await statusInSql(mine)).toEqual(["pending"]);
  });
});
