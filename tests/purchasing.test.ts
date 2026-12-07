import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asc, eq, inArray } from "drizzle-orm";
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
  purchasePhotos,
  purchases,
  users,
} from "@/db/schema";
import { saveOrder } from "@/services/orders";
import { normalizePurchaseDetails, recordPurchase, updatePurchase, type PurchaseDetails } from "@/services/purchasing";
import { ServiceError, type ServiceContext } from "@/services/types";
import { allocateOldestFirst } from "@/lib/allocate";

const TAG = `purchasing-${Date.now()}`;

let orgId: string;
let otherOrgId: string;
let userId: string;
let customerId: string;
let productId: string;
let otherProductId: string;
let optionId: string;

const DETAILS: PurchaseDetails = { purchasedOn: "2026-12-01", totalAmount: "84,500", platform: "lazada" };

function asOrg<T>(org: string, fn: (ctx: ServiceContext) => Promise<T>) {
  return withOrganizationScope(org, (tx) => fn({ organizationId: org, userId, tx }));
}

/** Places a one-line order and returns that line's id. */
async function placeLine(quantity: number, product: string = productId): Promise<string> {
  const { orderId } = await asOrg(orgId, (ctx) =>
    saveOrder(ctx, {
      customerId,
      place: true,
      items: [{ productId: product, modifierOptionIds: product === productId ? [optionId] : [], quantity }],
    }),
  );
  const [item] = await asOrg(orgId, ({ tx }) =>
    tx.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.orderId, orderId)),
  );
  return item.id;
}

async function photosOf(purchaseId: string): Promise<string[]> {
  const rows = await asOrg(orgId, ({ tx }) =>
    tx
      .select({ url: purchasePhotos.url })
      .from(purchasePhotos)
      .where(eq(purchasePhotos.purchaseId, purchaseId))
      .orderBy(asc(purchasePhotos.sortOrder)),
  );
  return rows.map((r) => r.url);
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
    const [otherProduct] = await tx
      .insert(products)
      .values({ organizationId: orgId, name: `${TAG}-product-2`, description: "fixture", createdBy: userId })
      .returning({ id: products.id });
    otherProductId = otherProduct.id;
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
      await tx.delete(purchasePhotos).where(eq(purchasePhotos.organizationId, org));
      await tx.delete(purchases).where(eq(purchases.organizationId, org));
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
    const result = await asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 3 }], shortfall: "keep", details: DETAILS }));

    expect(result).toEqual({ purchased: 3, kept: 0, cancelled: 0, purchaseId: expect.any(String) });
    const { base, remainder, count } = await linesOf(id);
    expect(base.status).toBe("purchased");
    expect(base.quantity).toBe(3);
    expect(base.purchasedAt).not.toBeNull();
    expect(remainder).toBeNull();
    expect(count).toBe(1);
  });

  it("splits a part-bought line: the original keeps what was bought, the rest stays pending", async () => {
    const id = await placeLine(5);
    const result = await asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 1 }], shortfall: "keep", details: DETAILS }));

    expect(result).toEqual({ purchased: 1, kept: 4, cancelled: 0, purchaseId: expect.any(String) });
    const { base, remainder } = await linesOf(id);
    expect(base.status).toBe("purchased");
    expect(base.quantity).toBe(1);
    expect(remainder).not.toBeNull();
    expect(remainder!.status).toBe("to_buy");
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
      recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 2 }], shortfall: "cant_source", details: DETAILS }),
    );

    expect(result).toEqual({ purchased: 2, kept: 0, cancelled: 3, purchaseId: expect.any(String) });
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
      recordPurchase(ctx, { lines: [{ orderItemId: kept, bought: 0 }], shortfall: "keep", details: DETAILS }),
    );
    expect(result).toEqual({ purchased: 0, kept: 2, cancelled: 0, purchaseId: null });
    expect((await linesOf(kept)).base.status).toBe("to_buy");

    await asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: dropped, bought: 0 }], shortfall: "cant_source", details: DETAILS }));
    const { base, count } = await linesOf(dropped);
    expect(base.status).toBe("cancelled");
    expect(base.cancellationReason).toBe(CANT_SOURCE_REASON);
    expect(count).toBe(1);
  });

  it("writes nothing if any line is no longer pending", async () => {
    const fresh = await placeLine(2);
    const done = await placeLine(2);
    await asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: done, bought: 2 }], shortfall: "keep", details: DETAILS }));

    await expect(
      asOrg(orgId, (ctx) =>
        recordPurchase(ctx, {
          lines: [
            { orderItemId: fresh, bought: 2 },
            { orderItemId: done, bought: 2 },
          ],
          shortfall: "keep",
          details: DETAILS,
        }),
      ),
    ).rejects.toThrow(ServiceError);
    expect((await linesOf(fresh)).base.status).toBe("to_buy");
  });

  it("rejects buying more than the line asked for", async () => {
    const id = await placeLine(2);
    await expect(
      asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 3 }], shortfall: "keep", details: DETAILS })),
    ).rejects.toThrow(ServiceError);
    expect((await linesOf(id)).base.status).toBe("to_buy");
  });

  it("can't touch another Store's lines", async () => {
    const id = await placeLine(2);
    await expect(
      asOrg(otherOrgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 2 }], shortfall: "keep", details: DETAILS })),
    ).rejects.toThrow(ServiceError);
    expect((await linesOf(id)).base.status).toBe("to_buy");
  });
});

describe("Purchases", () => {
  it("records one Purchase for a checkout spanning several Products, linked from the bought lines only", async () => {
    const a = await placeLine(5);
    const b = await placeLine(2, otherProductId);
    const result = await asOrg(orgId, (ctx) =>
      recordPurchase(ctx, {
        lines: [
          { orderItemId: a, bought: 3 },
          { orderItemId: b, bought: 2 },
        ],
        shortfall: "keep",
        details: {
          ...DETAILS,
          platformOrderRef: "  LZ-8812 ",
          photoUrls: ["https://files.example/invoice-1.jpg", "https://files.example/invoice-2.jpg"],
        },
      }),
    );
    expect(result.purchaseId).not.toBeNull();

    const [purchase] = await asOrg(orgId, ({ tx }) => tx.select().from(purchases).where(eq(purchases.id, result.purchaseId!)));
    expect(purchase.totalAmount).toBe("84500.00");
    expect(purchase.purchasedOn).toBe("2026-12-01");
    expect(purchase.platform).toBe("lazada");
    expect(purchase.platformOrderRef).toBe("LZ-8812");
    expect(purchase.purchasedById).toBe(userId);
    expect(await photosOf(result.purchaseId!)).toEqual([
      "https://files.example/invoice-1.jpg",
      "https://files.example/invoice-2.jpg",
    ]);

    const lineA = await linesOf(a);
    expect(lineA.base.purchaseId).toBe(result.purchaseId);
    // The pending remainder wasn't bought by this checkout.
    expect(lineA.remainder!.purchaseId).toBeNull();
    expect((await linesOf(b)).base.purchaseId).toBe(result.purchaseId);
  });

  it("needs the details whenever anything was bought, and writes nothing without them", async () => {
    const id = await placeLine(2);
    await expect(
      asOrg(orgId, (ctx) => recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 1 }], shortfall: "keep" })),
    ).rejects.toThrow("Enter the purchase details.");
    await expect(
      asOrg(orgId, (ctx) =>
        recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 1 }], shortfall: "keep", details: { ...DETAILS, totalAmount: "0" } }),
      ),
    ).rejects.toThrow("Enter the total you paid.");
    const { base, count } = await linesOf(id);
    expect(base.status).toBe("to_buy");
    expect(count).toBe(1);
  });

  it("creates no Purchase when nothing was bought", async () => {
    const id = await placeLine(2);
    const result = await asOrg(orgId, (ctx) =>
      recordPurchase(ctx, { lines: [{ orderItemId: id, bought: 0 }], shortfall: "cant_source" }),
    );
    expect(result.purchaseId).toBeNull();
    expect((await linesOf(id)).base.purchaseId).toBeNull();
  });

  it("adds and removes invoice photos later, and only within the Store", async () => {
    const id = await placeLine(1);
    const { purchaseId } = await asOrg(orgId, (ctx) =>
      recordPurchase(ctx, {
        lines: [{ orderItemId: id, bought: 1 }],
        shortfall: "keep",
        details: { ...DETAILS, photoUrls: ["https://files.example/first.jpg"] },
      }),
    );
    // The edit sends the whole set to keep: the first photo dropped, two added.
    const edited = {
      ...DETAILS,
      totalAmount: "90000",
      photoUrls: ["https://files.example/later-1.jpg", "https://files.example/later-2.jpg"],
    };

    await expect(asOrg(otherOrgId, (ctx) => updatePurchase(ctx, purchaseId!, edited))).rejects.toThrow(ServiceError);
    expect(await photosOf(purchaseId!)).toEqual(["https://files.example/first.jpg"]);

    await asOrg(orgId, (ctx) => updatePurchase(ctx, purchaseId!, edited));
    const [purchase] = await asOrg(orgId, ({ tx }) => tx.select().from(purchases).where(eq(purchases.id, purchaseId!)));
    expect(purchase.totalAmount).toBe("90000.00");
    expect(await photosOf(purchaseId!)).toEqual(["https://files.example/later-1.jpg", "https://files.example/later-2.jpg"]);
  });

  it("can't read another Store's invoice photos", async () => {
    const id = await placeLine(1);
    const { purchaseId } = await asOrg(orgId, (ctx) =>
      recordPurchase(ctx, {
        lines: [{ orderItemId: id, bought: 1 }],
        shortfall: "keep",
        details: { ...DETAILS, photoUrls: ["https://files.example/private.jpg"] },
      }),
    );
    const seen = await asOrg(otherOrgId, ({ tx }) =>
      tx.select().from(purchasePhotos).where(eq(purchasePhotos.purchaseId, purchaseId!)),
    );
    expect(seen).toEqual([]);
  });
});

describe("normalizePurchaseDetails", () => {
  const today = new Date("2026-12-07T05:00:00Z");

  it("accepts a typed total with separators and trims the order number", () => {
    expect(normalizePurchaseDetails({ ...DETAILS, totalAmount: "1,250.5", platformOrderRef: "   " }, today)).toEqual({
      header: { purchasedOn: "2026-12-01", totalAmount: "1250.50", platform: "lazada", platformOrderRef: null },
      photoUrls: [],
    });
  });

  it("rejects a photo that isn't an uploaded https URL, and too many photos", () => {
    expect(() => normalizePurchaseDetails({ ...DETAILS, photoUrls: ["blob:abc"] }, today)).toThrow(ServiceError);
    const eleven = Array.from({ length: 11 }, (_, i) => `https://files.example/${i}.jpg`);
    expect(() => normalizePurchaseDetails({ ...DETAILS, photoUrls: eleven }, today)).toThrow(ServiceError);
  });

  it("rejects a bad day, a future day and an unknown platform", () => {
    expect(() => normalizePurchaseDetails({ ...DETAILS, purchasedOn: "2026-02-30" }, today)).toThrow(ServiceError);
    expect(() => normalizePurchaseDetails({ ...DETAILS, purchasedOn: "2026-12-20" }, today)).toThrow(ServiceError);
    // One day ahead is the Supplier's own timezone, not the future.
    expect(() => normalizePurchaseDetails({ ...DETAILS, purchasedOn: "2026-12-08" }, today)).not.toThrow();
    expect(() => normalizePurchaseDetails({ ...DETAILS, platform: "amazon" as never }, today)).toThrow(ServiceError);
  });

  it("accepts every platform the business buys from", () => {
    for (const platform of ["lazada", "tiktok_shop", "shopee", "shein", "other"] as const) {
      expect(normalizePurchaseDetails({ ...DETAILS, platform }, today).header.platform).toBe(platform);
    }
  });
});
