import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { asc, eq, inArray } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import { customers, orderItemModifiers, orderItems, orders, organizations, products, purchasePhotos, purchases, users } from "@/db/schema";
import { createCustomer } from "@/services/customers";
import { cancelOrderItem, saveOrder } from "@/services/orders";
import { markPacked, markReceived, sendPackedItems } from "@/services/parcels";
import { recordPurchase } from "@/services/purchasing";
import { cancelUnsourced, markUnsourced, retryUnsourced } from "@/services/sourcing";
import { ServiceError, type ServiceContext } from "@/services/types";
import { orderStatusOf } from "@/lib/order-status";

// The core loop, end to end, through the same services the Server Actions
// call, on the real database (docs/roadmap.md, Phase 0 "one end-to-end
// test"). One Order goes all the way: Support logs it, the Supplier buys
// part of it and can't source the rest, Support decides on what couldn't be
// bought, the Supplier buys the retried line, Support receives, packs and
// sends it. The per-step rules have their own tests; this one checks the
// steps fit together and the Order's status is right at every stage.

const TAG = `core-loop-${Date.now()}`;

let orgId: string;
let supportId: string;
let supplierId: string;
let shirtId: string;
let capId: string;

function as<T>(userId: string, fn: (ctx: ServiceContext) => Promise<T>) {
  return withOrganizationScope(orgId, (tx) => fn({ organizationId: orgId, userId, tx }));
}

async function lines(orderId: string) {
  return as(supportId, ({ tx }) =>
    tx
      .select({
        id: orderItems.id,
        productId: orderItems.productId,
        quantity: orderItems.quantity,
        status: orderItems.status,
        purchaseId: orderItems.purchaseId,
        cancellationReason: orderItems.cancellationReason,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.createdAt), asc(orderItems.quantity)),
  );
}

async function orderStatus(orderId: string) {
  return orderStatusOf(true, await lines(orderId));
}

beforeAll(async () => {
  const [org] = await db.insert(organizations).values({ name: `${TAG}-store`, slug: `${TAG}-store` }).returning({ id: organizations.id });
  orgId = org.id;
  const people = await db
    .insert(users)
    .values([
      { name: `${TAG} support`, email: `${TAG}-support@core-loop.test` },
      { name: `${TAG} supplier`, email: `${TAG}-supplier@core-loop.test` },
    ])
    .returning({ id: users.id });
  [supportId, supplierId] = people.map((p) => p.id);
  const made = await as(supportId, ({ tx }) =>
    tx
      .insert(products)
      .values([
        { organizationId: orgId, name: `${TAG} shirt`, description: "fixture", createdBy: supportId },
        { organizationId: orgId, name: `${TAG} cap`, description: "fixture", createdBy: supportId },
      ])
      .returning({ id: products.id }),
  );
  [shirtId, capId] = made.map((p) => p.id);
});

afterAll(async () => {
  await withOrganizationScope(orgId, async (tx) => {
    const owned = await tx.select({ id: orders.id }).from(orders).where(eq(orders.organizationId, orgId));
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
    await tx.delete(purchasePhotos).where(eq(purchasePhotos.organizationId, orgId));
    await tx.delete(purchases).where(eq(purchases.organizationId, orgId));
    await tx.delete(products).where(eq(products.organizationId, orgId));
    await tx.delete(customers).where(eq(customers.organizationId, orgId));
  });
  await db.delete(users).where(inArray(users.id, [supportId, supplierId]));
  await db.delete(organizations).where(eq(organizations.id, orgId));
});

describe("core loop: order → buy → unsourced → receive → pack → send", () => {
  it("takes one Order from logging to Sent, through a short buy and an Unsourced decision", async () => {
    // 1. Support logs the Order: 3 shirts and 1 cap, for a new Customer.
    const customer = await as(supportId, (ctx) =>
      createCustomer(ctx, { name: `${TAG} Aung Aung`, phone: "09 7812 3456", address: "No.12, Hlaing, Yangon" }),
    );
    const { orderId } = await as(supportId, (ctx) =>
      saveOrder(ctx, {
        source: "facebook",
        customerId: customer.id,
        place: true,
        items: [
          { productId: shirtId, modifierOptionIds: [], quantity: 3 },
          { productId: capId, modifierOptionIds: [], quantity: 1 },
        ],
      }),
    );
    let rows = await lines(orderId);
    expect(rows.map((r) => r.status)).toEqual(["to_buy", "to_buy"]);
    expect(await orderStatus(orderId)).toBe("pending");
    const shirt = rows.find((r) => r.productId === shirtId)!;
    const cap = rows.find((r) => r.productId === capId)!;

    // 2. The Supplier finds only 2 shirts and hands the third to Support;
    //    the cap is sold out.
    const bought = await as(supplierId, (ctx) =>
      recordPurchase(ctx, {
        lines: [{ orderItemId: shirt.id, bought: 2 }],
        shortfall: "cant_source",
        details: { purchasedOn: "2026-12-01", totalAmount: "1,250" },
      }),
    );
    expect(bought).toMatchObject({ purchased: 2, unsourced: 1 });
    await as(supplierId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: cap.id }], reason: "sold_out", note: "Gone everywhere" }));

    rows = await lines(orderId);
    const shirtsBought = rows.find((r) => r.id === shirt.id)!;
    const shirtShort = rows.find((r) => r.productId === shirtId && r.id !== shirt.id)!;
    expect(shirtsBought).toMatchObject({ status: "purchased", quantity: 2, purchaseId: bought.purchaseId });
    expect(shirtShort).toMatchObject({ status: "unsourced", quantity: 1 });
    expect(rows.find((r) => r.id === cap.id)!.status).toBe("unsourced");
    // Unsourced is still in progress: Support hasn't decided yet.
    expect(await orderStatus(orderId)).toBe("pending");

    // 3. Support decides: the customer will wait for the third shirt, and
    //    doesn't want the cap any more. Cancelling an Unsourced item is only
    //    possible from Support's own decision, not the generic cancel.
    await as(supportId, (ctx) => retryUnsourced(ctx, { orderItemId: shirtShort.id, note: "Customer will wait" }));
    await expect(as(supportId, (ctx) => cancelOrderItem(ctx, { orderItemId: cap.id }))).rejects.toThrow(ServiceError);
    await as(supportId, (ctx) => cancelUnsourced(ctx, { orderItemId: cap.id }));

    // 4. The Supplier buys the retried shirt.
    const second = await as(supplierId, (ctx) =>
      recordPurchase(ctx, {
        lines: [{ orderItemId: shirtShort.id, bought: 1 }],
        shortfall: "keep",
        details: { purchasedOn: "2026-12-03", totalAmount: "620" },
      }),
    );
    expect(second).toMatchObject({ purchased: 1, unsourced: 0 });

    // 5. Support receives and packs both shirt lines. Packing before
    //    receiving is refused.
    await expect(as(supportId, (ctx) => markPacked(ctx, { orderItemId: shirt.id }))).rejects.toThrow(ServiceError);
    for (const id of [shirt.id, shirtShort.id]) {
      await as(supportId, (ctx) => markReceived(ctx, { orderItemId: id }));
      await as(supportId, (ctx) => markPacked(ctx, { orderItemId: id }));
    }
    rows = await lines(orderId);
    expect(rows.filter((r) => r.productId === shirtId).map((r) => r.status)).toEqual(["packed", "packed"]);
    expect(await orderStatus(orderId)).toBe("pending");

    // 6. Support sends the Order: both shirt lines go, the cancelled cap
    //    stays cancelled, and the Order is Completed.
    const sent = await as(supportId, (ctx) => sendPackedItems(ctx, { orderId }));
    expect(sent).toBe(2);
    rows = await lines(orderId);
    expect(rows.filter((r) => r.productId === shirtId).every((r) => r.status === "sent")).toBe(true);
    expect(rows.find((r) => r.id === cap.id)!.status).toBe("cancelled");
    expect(await orderStatus(orderId)).toBe("completed");

    // 7. And it's final: a Sent line can't be cancelled afterwards.
    await expect(as(supportId, (ctx) => cancelOrderItem(ctx, { orderItemId: shirt.id }))).rejects.toThrow(/already been sent/);
  });
});
