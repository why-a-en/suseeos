import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import { CANCEL_REST_REASON, customers, orderItemModifiers, orderItems, orders, organizations, products, users } from "@/db/schema";
import { saveOrder } from "@/services/orders";
import { cancelRest, loadSiblings, sendPackedItems } from "@/services/parcels";
import { ServiceError, type ServiceContext } from "@/services/types";
import { readinessHint, readinessOf, type Sibling } from "@/lib/order-readiness";

const TAG = `parcels-${Date.now()}`;

let orgId: string;
let otherOrgId: string;
let userId: string;
let customerId: string;
let productId: string;

type Status = "pending" | "purchased" | "received" | "packed" | "completed" | "cancelled";

function asOrg<T>(org: string, fn: (ctx: ServiceContext) => Promise<T>) {
  return withOrganizationScope(org, (tx) => fn({ organizationId: org, userId, tx }));
}

/** Places an order with one single-unit line per status, then forces each
 *  line to that status. Returns the order id and line ids in order. */
async function orderWith(statuses: Status[]): Promise<{ orderId: string; ids: string[] }> {
  const { orderId } = await asOrg(orgId, (ctx) =>
    saveOrder(ctx, {
      customerId,
      place: true,
      items: statuses.map((_, i) => ({ productId, modifierOptionIds: [], quantity: i + 1 })),
    }),
  );
  const rows = await asOrg(orgId, ({ tx }) =>
    tx.select({ id: orderItems.id, quantity: orderItems.quantity }).from(orderItems).where(eq(orderItems.orderId, orderId)),
  );
  rows.sort((a, b) => a.quantity - b.quantity);
  await asOrg(orgId, async ({ tx }) => {
    for (const [i, row] of rows.entries()) {
      await tx.update(orderItems).set({ status: statuses[i] }).where(eq(orderItems.id, row.id));
    }
  });
  return { orderId, ids: rows.map((r) => r.id) };
}

async function statusesOf(orderId: string) {
  const rows = await asOrg(orgId, ({ tx }) =>
    tx
      .select({ quantity: orderItems.quantity, status: orderItems.status, reason: orderItems.cancellationReason })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId)),
  );
  return rows.sort((a, b) => a.quantity - b.quantity);
}

beforeAll(async () => {
  const [org] = await db.insert(organizations).values({ name: `${TAG}-org`, slug: `${TAG}-org` }).returning({ id: organizations.id });
  const [other] = await db.insert(organizations).values({ name: `${TAG}-other`, slug: `${TAG}-other` }).returning({ id: organizations.id });
  orgId = org.id;
  otherOrgId = other.id;
  const [user] = await db.insert(users).values({ name: `${TAG} agent`, email: `${TAG}@parcels.test` }).returning({ id: users.id });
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

const sib = (status: Sibling["status"], extra: Partial<Sibling> = {}): Sibling => ({
  id: crypto.randomUUID(),
  status,
  productName: "Earbuds",
  quantity: 4,
  short: false,
  ...extra,
});

describe("readinessOf", () => {
  it("is ready when every open item is packed, ignoring cancelled and completed ones", () => {
    const r = readinessOf([sib("packed"), sib("cancelled"), sib("completed"), sib("packed")]);
    expect(r).toMatchObject({ ready: true, packed: 2, open: 2 });
    expect(readinessHint(r)).toBe("Order ready · 2 of 2 packed");
  });

  it("is waiting while anything open isn't packed, and names it", () => {
    const r = readinessOf([sib("packed"), sib("pending", { short: true }), sib("received")]);
    expect(r).toMatchObject({ ready: false, packed: 1, open: 3 });
    expect(readinessHint(r)).toBe("Waiting · 1 of 3 packed · Earbuds +1");
  });

  it("is not ready with nothing open", () => {
    expect(readinessOf([sib("completed")]).ready).toBe(false);
  });
});

describe("loadSiblings", () => {
  it("returns every item of the order, whatever its status", async () => {
    const { orderId } = await orderWith(["packed", "pending", "cancelled"]);
    const siblings = await asOrg(orgId, (ctx) => loadSiblings(ctx, [orderId]));
    expect(siblings.get(orderId)!.map((s) => s.status).sort()).toEqual(["cancelled", "packed", "pending"]);
  });
});

describe("sendPackedItems", () => {
  it("completes only the packed items and leaves the rest waiting", async () => {
    const { orderId } = await orderWith(["packed", "packed", "purchased"]);
    const sent = await asOrg(orgId, (ctx) => sendPackedItems(ctx, { orderId }));
    expect(sent).toBe(2);
    expect((await statusesOf(orderId)).map((r) => r.status)).toEqual(["completed", "completed", "purchased"]);
  });

  it("refuses when nothing is packed", async () => {
    const { orderId } = await orderWith(["received"]);
    await expect(asOrg(orgId, (ctx) => sendPackedItems(ctx, { orderId }))).rejects.toThrow(ServiceError);
  });

  it("can't send another Store's order", async () => {
    const { orderId } = await orderWith(["packed"]);
    await expect(asOrg(otherOrgId, (ctx) => sendPackedItems(ctx, { orderId }))).rejects.toThrow(ServiceError);
    expect((await statusesOf(orderId))[0].status).toBe("packed");
  });
});

describe("cancelRest", () => {
  it("cancels everything not packed yet, so the order becomes ready", async () => {
    const { orderId } = await orderWith(["packed", "pending", "purchased", "received", "completed"]);
    const cancelled = await asOrg(orgId, (ctx) => cancelRest(ctx, { orderId }));
    expect(cancelled).toBe(3);
    const rows = await statusesOf(orderId);
    expect(rows.map((r) => r.status)).toEqual(["packed", "cancelled", "cancelled", "cancelled", "completed"]);
    expect(rows[1].reason).toBe(CANCEL_REST_REASON);

    const siblings = await asOrg(orgId, (ctx) => loadSiblings(ctx, [orderId]));
    expect(readinessOf(siblings.get(orderId)!).ready).toBe(true);
  });

  it("refuses when nothing is waiting", async () => {
    const { orderId } = await orderWith(["packed"]);
    await expect(asOrg(orgId, (ctx) => cancelRest(ctx, { orderId }))).rejects.toThrow(ServiceError);
  });
});
