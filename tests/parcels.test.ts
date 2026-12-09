import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import { CANCEL_REST_REASON, customers, orderItemModifiers, orderItems, orders, organizations, products, users } from "@/db/schema";
import { cancelOrderItem, saveOrder } from "@/services/orders";
import { canWorkParcels, cancelRest, loadSiblings, markPacked, markReceived, sendPackedItems } from "@/services/parcels";
import { ServiceError, type ServiceContext } from "@/services/types";
import { readinessHint, readinessOf, type Sibling } from "@/lib/order-readiness";

const TAG = `parcels-${Date.now()}`;

let orgId: string;
let otherOrgId: string;
let userId: string;
let customerId: string;
let productId: string;

type Status = "to_buy" | "unsourced" | "purchased" | "received" | "packed" | "sent" | "cancelled";

function asOrg<T>(org: string, fn: (ctx: ServiceContext) => Promise<T>) {
  return withOrganizationScope(org, (tx) => fn({ organizationId: org, userId, tx }));
}

/** Places an order with one single-unit line per status, then forces each
 *  line to that status. Returns the order id and line ids in order. */
async function orderWith(statuses: Status[]): Promise<{ orderId: string; ids: string[] }> {
  const { orderId } = await asOrg(orgId, (ctx) =>
    saveOrder(ctx, {
        source: "facebook",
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
    const r = readinessOf([sib("packed"), sib("cancelled"), sib("sent"), sib("packed")]);
    expect(r).toMatchObject({ ready: true, packed: 2, open: 2 });
    expect(readinessHint(r)).toBe("Order ready · 2 of 2 packed");
  });

  it("is waiting while anything open isn't packed, and names it", () => {
    const r = readinessOf([sib("packed"), sib("to_buy", { short: true }), sib("received")]);
    expect(r).toMatchObject({ ready: false, packed: 1, open: 3 });
    expect(readinessHint(r)).toBe("Waiting · 1 of 3 packed · Earbuds +1");
  });

  it("is not ready with nothing open", () => {
    expect(readinessOf([sib("sent")]).ready).toBe(false);
  });
});

describe("loadSiblings", () => {
  it("returns every item of the order, whatever its status", async () => {
    const { orderId } = await orderWith(["packed", "to_buy", "cancelled"]);
    const siblings = await asOrg(orgId, (ctx) => loadSiblings(ctx, [orderId]));
    expect(siblings.get(orderId)!.map((s) => s.status).sort()).toEqual(["cancelled", "packed", "to_buy"]);
  });
});

describe("sendPackedItems", () => {
  it("completes only the packed items and leaves the rest waiting", async () => {
    const { orderId } = await orderWith(["packed", "packed", "purchased"]);
    const sent = await asOrg(orgId, (ctx) => sendPackedItems(ctx, { orderId }));
    expect(sent).toBe(2);
    expect((await statusesOf(orderId)).map((r) => r.status)).toEqual(["sent", "sent", "purchased"]);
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
    const { orderId } = await orderWith(["packed", "to_buy", "purchased", "received", "sent"]);
    const cancelled = await asOrg(orgId, (ctx) => cancelRest(ctx, { orderId }));
    expect(cancelled).toBe(3);
    const rows = await statusesOf(orderId);
    expect(rows.map((r) => r.status)).toEqual(["packed", "cancelled", "cancelled", "cancelled", "sent"]);
    expect(rows[1].reason).toBe(CANCEL_REST_REASON);

    const siblings = await asOrg(orgId, (ctx) => loadSiblings(ctx, [orderId]));
    expect(readinessOf(siblings.get(orderId)!).ready).toBe(true);
  });

  it("refuses when nothing is waiting", async () => {
    const { orderId } = await orderWith(["packed"]);
    await expect(asOrg(orgId, (ctx) => cancelRest(ctx, { orderId }))).rejects.toThrow(ServiceError);
  });
});

describe("markReceived / markPacked", () => {
  it("moves one item a single step and stamps when", async () => {
    const { orderId, ids } = await orderWith(["purchased"]);
    await asOrg(orgId, (ctx) => markReceived(ctx, { orderItemId: ids[0] }));
    expect((await statusesOf(orderId))[0].status).toBe("received");
    await asOrg(orgId, (ctx) => markPacked(ctx, { orderItemId: ids[0] }));
    expect((await statusesOf(orderId))[0].status).toBe("packed");
    const [row] = await asOrg(orgId, ({ tx }) =>
      tx.select({ receivedAt: orderItems.receivedAt, packedAt: orderItems.packedAt }).from(orderItems).where(eq(orderItems.id, ids[0])),
    );
    expect(row.receivedAt).not.toBeNull();
    expect(row.packedAt).not.toBeNull();
  });

  it("refuses to receive anything that isn't Purchased", async () => {
    const { orderId, ids } = await orderWith(["to_buy", "received", "packed", "sent", "cancelled"]);
    for (const id of ids) {
      await expect(asOrg(orgId, (ctx) => markReceived(ctx, { orderItemId: id }))).rejects.toThrow(ServiceError);
    }
    expect((await statusesOf(orderId)).map((r) => r.status)).toEqual(["to_buy", "received", "packed", "sent", "cancelled"]);
  });

  it("refuses to pack anything that isn't Received", async () => {
    const { orderId, ids } = await orderWith(["to_buy", "purchased", "packed", "sent", "cancelled"]);
    for (const id of ids) {
      await expect(asOrg(orgId, (ctx) => markPacked(ctx, { orderItemId: id }))).rejects.toThrow(ServiceError);
    }
    expect((await statusesOf(orderId)).map((r) => r.status)).toEqual(["to_buy", "purchased", "packed", "sent", "cancelled"]);
  });

  it("can't move another Store's item", async () => {
    const { ids } = await orderWith(["purchased"]);
    await expect(asOrg(otherOrgId, (ctx) => markReceived(ctx, { orderItemId: ids[0] }))).rejects.toThrow(ServiceError);
  });
});

describe("cancelOrderItem", () => {
  it("cancels an item still in progress", async () => {
    const { orderId, ids } = await orderWith(["to_buy", "purchased", "received", "packed"]);
    for (const id of ids) await asOrg(orgId, (ctx) => cancelOrderItem(ctx, { orderItemId: id, reason: "changed mind" }));
    const rows = await statusesOf(orderId);
    expect(rows.every((r) => r.status === "cancelled" && r.reason === "changed mind")).toBe(true);
  });

  it("refuses a Sent item, and leaves it Sent", async () => {
    const { orderId, ids } = await orderWith(["sent"]);
    await expect(asOrg(orgId, (ctx) => cancelOrderItem(ctx, { orderItemId: ids[0] }))).rejects.toThrow(/already been sent/);
    expect((await statusesOf(orderId))[0].status).toBe("sent");
  });

  it("refuses an item already cancelled", async () => {
    const { ids } = await orderWith(["cancelled"]);
    await expect(asOrg(orgId, (ctx) => cancelOrderItem(ctx, { orderItemId: ids[0] }))).rejects.toThrow(/already cancelled/);
  });

  it("sends an Unsourced item to Support's inbox instead", async () => {
    const { orderId, ids } = await orderWith(["unsourced"]);
    await expect(asOrg(orgId, (ctx) => cancelOrderItem(ctx, { orderItemId: ids[0] }))).rejects.toThrow(/Unsourced/);
    expect((await statusesOf(orderId))[0].status).toBe("unsourced");
  });
});

describe("canWorkParcels", () => {
  it("is Support Agents and Admins, never a Supplier", () => {
    expect(canWorkParcels("support_agent")).toBe(true);
    expect(canWorkParcels("admin")).toBe(true);
    expect(canWorkParcels("supplier")).toBe(false);
  });
});
