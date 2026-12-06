import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import {
  CANT_SOURCE_REASON,
  customers,
  modifierOptions,
  modifiers,
  orderItemModifiers,
  orderItems,
  orders,
  organizations,
  products,
  users,
} from "@/db/schema";
import { saveOrder } from "@/services/orders";
import { recordPurchase } from "@/services/purchasing";
import { ServiceError, type ServiceContext } from "@/services/types";
import { allocateOldestFirst } from "@/lib/allocate";

const TAG = `purchasing-${Date.now()}`;

let orgId: string;
let otherOrgId: string;
let userId: string;
let customerId: string;
let productId: string;
let optionId: string;

function asOrg<T>(org: string, fn: (ctx: ServiceContext) => Promise<T>) {
  return withOrganizationScope(org, (tx) => fn({ organizationId: org, userId, tx }));
}

/** Places a one-line order and returns that line's id. */
async function placeLine(quantity: number): Promise<string> {
  const { orderId } = await asOrg(orgId, (ctx) =>
    saveOrder(ctx, { customerId, place: true, items: [{ productId, modifierOptionIds: [optionId], quantity }] }),
  );
  const [item] = await asOrg(orgId, ({ tx }) =>
    tx.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.orderId, orderId)),
  );
  return item.id;
}

async function linesOf(orderItemId: string) {
  return asOrg(orgId, async ({ tx }) => {
    const [base] = await tx.select().from(orderItems).where(eq(orderItems.id, orderItemId));
    const all = await tx.select().from(orderItems).where(eq(orderItems.orderId, base.orderId));
    return { base, remainder: all.find((r) => r.splitFromId === orderItemId) ?? null, count: all.length };
  });
}

beforeAll(async () => {
  const [org] = await db.insert(organizations).values({ name: `${TAG}-org`, slug: `${TAG}-org` }).returning({ id: organizations.id });
  const [other] = await db.insert(organizations).values({ name: `${TAG}-other`, slug: `${TAG}-other` }).returning({ id: organizations.id });
  orgId = org.id;
  otherOrgId = other.id;
  const [user] = await db.insert(users).values({ name: `${TAG} agent`, email: `${TAG}@purchasing.test` }).returning({ id: users.id });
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
    const [modifier] = await tx.insert(modifiers).values({ organizationId: orgId, name: `${TAG}-Color` }).returning({ id: modifiers.id });
    const [option] = await tx
      .insert(modifierOptions)
      .values({ organizationId: orgId, modifierId: modifier.id, value: "Black" })
      .returning({ id: modifierOptions.id });
    optionId = option.id;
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
      await tx.delete(modifierOptions).where(eq(modifierOptions.organizationId, org));
      await tx.delete(modifiers).where(eq(modifiers.organizationId, org));
      await tx.delete(products).where(eq(products.organizationId, org));
      await tx.delete(customers).where(eq(customers.organizationId, org));
    });
  }
  await db.delete(users).where(eq(users.id, userId));
  await db.delete(organizations).where(inArray(organizations.id, [orgId, otherOrgId]));
});

describe("allocateOldestFirst", () => {
  it("fills each line completely before the next gets any", () => {
    expect(allocateOldestFirst([3, 2, 5], 6)).toEqual([3, 2, 1]);
    expect(allocateOldestFirst([3, 2, 5], 0)).toEqual([0, 0, 0]);
    expect(allocateOldestFirst([3, 2, 5], 99)).toEqual([3, 2, 5]);
  });
});

describe("recordPurchase", () => {
  it("moves a fully bought line to Purchased without splitting it", async () => {
    const id = await placeLine(3);
    const result = await asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 3 }], shortfall: "keep" }));

    expect(result).toEqual({ purchased: 3, kept: 0, cancelled: 0 });
    const { base, remainder, count } = await linesOf(id);
    expect(base.status).toBe("purchased");
    expect(base.quantity).toBe(3);
    expect(base.purchasedAt).not.toBeNull();
    expect(remainder).toBeNull();
    expect(count).toBe(1);
  });

  it("splits a part-bought line: the original keeps what was bought, the rest stays pending", async () => {
    const id = await placeLine(5);
    const result = await asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 1 }], shortfall: "keep" }));

    expect(result).toEqual({ purchased: 1, kept: 4, cancelled: 0 });
    const { base, remainder } = await linesOf(id);
    expect(base.status).toBe("purchased");
    expect(base.quantity).toBe(1);
    expect(remainder).not.toBeNull();
    expect(remainder!.status).toBe("pending");
    expect(remainder!.quantity).toBe(4);
    expect(remainder!.productId).toBe(productId);
    // Same createdAt, so it keeps its place in oldest-first order.
    expect(remainder!.createdAt.getTime()).toBe(base.createdAt.getTime());

    const copied = await asOrg(orgId, ({ tx }) =>
      tx.select().from(orderItemModifiers).where(eq(orderItemModifiers.orderItemId, remainder!.id)),
    );
    expect(copied.map((m) => m.modifierOptionId)).toEqual([optionId]);
  });

  it("cancels the remainder as can't source when asked to", async () => {
    const id = await placeLine(5);
    const result = await asOrg(orgId, (ctx) =>
      recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 2 }], shortfall: "cant_source" }),
    );

    expect(result).toEqual({ purchased: 2, kept: 0, cancelled: 3 });
    const { base, remainder } = await linesOf(id);
    expect(base.status).toBe("purchased");
    expect(remainder!.status).toBe("cancelled");
    expect(remainder!.quantity).toBe(3);
    expect(remainder!.cancellationReason).toBe(CANT_SOURCE_REASON);
  });

  it("leaves an unbought line pending, or cancels it whole, without splitting", async () => {
    const kept = await placeLine(2);
    const dropped = await placeLine(2);
    const result = await asOrg(orgId, (ctx) =>
      recordPurchase(ctx, { lines: [{ orderItemId: kept, bought: 0 }], shortfall: "keep" }),
    );
    expect(result).toEqual({ purchased: 0, kept: 2, cancelled: 0 });
    expect((await linesOf(kept)).base.status).toBe("pending");

    await asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: dropped, bought: 0 }], shortfall: "cant_source" }));
    const { base, count } = await linesOf(dropped);
    expect(base.status).toBe("cancelled");
    expect(base.cancellationReason).toBe(CANT_SOURCE_REASON);
    expect(count).toBe(1);
  });

  it("writes nothing if any line is no longer pending", async () => {
    const fresh = await placeLine(2);
    const done = await placeLine(2);
    await asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: done, bought: 2 }], shortfall: "keep" }));

    await expect(
      asOrg(orgId, (ctx) =>
        recordPurchase(ctx, {
          lines: [
            { orderItemId: fresh, bought: 2 },
            { orderItemId: done, bought: 2 },
          ],
          shortfall: "keep",
        }),
      ),
    ).rejects.toThrow(ServiceError);
    expect((await linesOf(fresh)).base.status).toBe("pending");
  });

  it("rejects buying more than the line asked for", async () => {
    const id = await placeLine(2);
    await expect(
      asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 3 }], shortfall: "keep" })),
    ).rejects.toThrow(ServiceError);
    expect((await linesOf(id)).base.status).toBe("pending");
  });

  it("can't touch another Store's lines", async () => {
    const id = await placeLine(2);
    await expect(
      asOrg(otherOrgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 2 }], shortfall: "keep" })),
    ).rejects.toThrow(ServiceError);
    expect((await linesOf(id)).base.status).toBe("pending");
  });
});
