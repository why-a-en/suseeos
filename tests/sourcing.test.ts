import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import { CANT_SOURCE_REASON, customers, orderItemModifiers, orderItems, orders, organizations, products, users } from "@/db/schema";
import { saveOrder } from "@/services/orders";
import { cancelUnsourced, markUnsourced, retryUnsourced, undoUnsourced } from "@/services/sourcing";
import { ServiceError, type ServiceContext } from "@/services/types";
import { orderStatusOf } from "@/lib/order-status";
import { readinessOf } from "@/lib/order-readiness";

// docs/adr/0013-unsourced-and-buy-sheet.md: a Supplier hands what they
// can't buy to Support, who sends it back to the queue or cancels it.

const TAG = `sourcing-${Date.now()}`;

let orgId: string;
let otherOrgId: string;
let supplierId: string;
let supportId: string;
let customerId: string;
let productId: string;

function asOrg<T>(org: string, fn: (ctx: ServiceContext) => Promise<T>, userId: string = supplierId) {
  return withOrganizationScope(org, (tx) => fn({ organizationId: org, userId, tx }));
}

async function placeLine(quantity: number): Promise<string> {
  const { orderId } = await asOrg(orgId, (ctx) =>
    saveOrder(ctx, { source: "facebook", customerId, place: true, items: [{ productId, modifierOptionIds: [], quantity }] }),
  );
  const [item] = await asOrg(orgId, ({ tx }) => tx.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.orderId, orderId)));
  return item.id;
}

async function row(id: string) {
  const [r] = await asOrg(orgId, ({ tx }) => tx.select().from(orderItems).where(eq(orderItems.id, id)));
  return r;
}

beforeAll(async () => {
  const [org] = await db.insert(organizations).values({ name: `${TAG}-org`, slug: `${TAG}-org` }).returning({ id: organizations.id });
  const [other] = await db.insert(organizations).values({ name: `${TAG}-other`, slug: `${TAG}-other` }).returning({ id: organizations.id });
  orgId = org.id;
  otherOrgId = other.id;
  const [supplier] = await db.insert(users).values({ name: `${TAG} supplier`, email: `${TAG}-s@sourcing.test` }).returning({ id: users.id });
  const [support] = await db.insert(users).values({ name: `${TAG} support`, email: `${TAG}-a@sourcing.test` }).returning({ id: users.id });
  supplierId = supplier.id;
  supportId = support.id;

  await asOrg(orgId, async ({ tx }) => {
    const [customer] = await tx
      .insert(customers)
      .values({ organizationId: orgId, name: `${TAG}-customer`, phone: "0900000000" })
      .returning({ id: customers.id });
    customerId = customer.id;
    const [product] = await tx
      .insert(products)
      .values({ organizationId: orgId, name: `${TAG}-product`, description: "fixture", createdBy: supplierId })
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
  await db.delete(users).where(inArray(users.id, [supplierId, supportId]));
  await db.delete(organizations).where(inArray(organizations.id, [orgId, otherOrgId]));
});

describe("markUnsourced", () => {
  it("hands To buy lines to Support with the reason, note and who", async () => {
    const a = await placeLine(2);
    const b = await placeLine(3);
    const { units, orderItemIds } = await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: a }, { orderItemId: b }], reason: "sold_out", note: "  only Black left " }));

    expect(units).toBe(5);
    expect(orderItemIds.sort()).toEqual([a, b].sort());
    const r = await row(a);
    expect(r.status).toBe("unsourced");
    expect(r.unsourcedReason).toBe("sold_out");
    expect(r.unsourcedNote).toBe("only Black left");
    expect(r.unsourcedById).toBe(supplierId);
    expect(r.unsourcedAt).toBeInstanceOf(Date);
    expect((await row(b)).status).toBe("unsourced");
  });

  it("only takes the reasons a Supplier can pick", async () => {
    const id = await placeLine(1);
    await expect(asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id }], reason: "short" }))).rejects.toThrow("Pick a reason.");
    expect((await row(id)).status).toBe("to_buy");
  });

  it("writes nothing if any line has already moved on", async () => {
    const fresh = await placeLine(1);
    const gone = await placeLine(1);
    await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: gone }], reason: "not_found" }));
    await expect(asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: fresh }, { orderItemId: gone }], reason: "not_found" }))).rejects.toThrow(
      ServiceError,
    );
    expect((await row(fresh)).status).toBe("to_buy");
  });

  it("can't touch another Store's lines", async () => {
    const id = await placeLine(1);
    await expect(asOrg(otherOrgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id }], reason: "other" }))).rejects.toThrow(ServiceError);
    expect((await row(id)).status).toBe("to_buy");
  });

  it("leaves the lines that weren't picked in the queue", async () => {
    const picked = await placeLine(1);
    const left = await placeLine(1);
    await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: picked }], reason: "sold_out" }));
    expect((await row(picked)).status).toBe("unsourced");
    expect((await row(left)).status).toBe("to_buy");
  });

  it("splits a part-bought line: the bought units stay, the rest goes", async () => {
    const id = await placeLine(5);
    const handed = await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id, keep: 3 }], reason: "sold_out" }));

    expect(handed.units).toBe(2);
    expect(handed.orderItemIds).toHaveLength(1);
    const kept = await row(id);
    expect(kept).toMatchObject({ status: "to_buy", quantity: 3, unsourcedReason: null });
    const rest = await row(handed.orderItemIds[0]);
    expect(rest).toMatchObject({ status: "unsourced", quantity: 2, unsourcedReason: "sold_out", splitFromId: id, orderId: kept.orderId });

    await asOrg(orgId, (ctx) => undoUnsourced(ctx, { orderItemIds: handed.orderItemIds }));
    expect((await row(rest.id)).status).toBe("to_buy");
  });

  it("won't keep as much as the line asks for, or nonsense", async () => {
    const id = await placeLine(2);
    for (const keep of [2, 3, -1, 0.5]) {
      await expect(asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id, keep }], reason: "other" }))).rejects.toThrow(ServiceError);
    }
    expect(await row(id)).toMatchObject({ status: "to_buy", quantity: 2 });
  });

  it("keeps the Order open and waiting while Support decides", async () => {
    expect(orderStatusOf(true, [{ status: "unsourced" }, { status: "sent" }])).toBe("pending");
    const r = readinessOf([
      { id: "a", status: "packed", productName: "Case", quantity: 1, short: false },
      { id: "b", status: "unsourced", productName: "Bag", quantity: 1, short: false },
    ]);
    expect(r.ready).toBe(false);
    expect(r.waitingOn.map((s) => s.id)).toEqual(["b"]);
  });
});

describe("Support's decision", () => {
  it("Try again sends it back to the queue with a note, keeping why it was handed over", async () => {
    const id = await placeLine(1);
    await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id }], reason: "sold_out", note: "no Cream" }));
    await asOrg(orgId, (ctx) => retryUnsourced(ctx, { orderItemId: id, note: "Customer is OK with Black" }), supportId);

    const r = await row(id);
    expect(r.status).toBe("to_buy");
    expect(r.retryNote).toBe("Customer is OK with Black");
    expect(r.retriedAt).toBeInstanceOf(Date);
    expect(r.unsourcedReason).toBe("sold_out");
    expect(r.unsourcedNote).toBe("no Cream");
  });

  it("won't try again without a note", async () => {
    const id = await placeLine(1);
    await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id }], reason: "sold_out" }));
    for (const note of ["", "   "]) {
      await expect(asOrg(orgId, (ctx) => retryUnsourced(ctx, { orderItemId: id, note }), supportId)).rejects.toThrow("Add a note");
    }
    expect((await row(id)).status).toBe("unsourced");
  });

  it("Cancel item is final, with the can't-source reason", async () => {
    const id = await placeLine(1);
    await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id }], reason: "too_expensive" }));
    await asOrg(orgId, (ctx) => cancelUnsourced(ctx, { orderItemId: id }), supportId);

    const r = await row(id);
    expect(r.status).toBe("cancelled");
    expect(r.cancellationReason).toBe(CANT_SOURCE_REASON);
    expect(r.cancelledAt).toBeInstanceOf(Date);
  });

  it("can only decide once, and only on an Unsourced item", async () => {
    const id = await placeLine(1);
    await expect(asOrg(orgId, (ctx) => cancelUnsourced(ctx, { orderItemId: id }), supportId)).rejects.toThrow(ServiceError);
    await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id }], reason: "other" }));
    await asOrg(orgId, (ctx) => retryUnsourced(ctx, { orderItemId: id, note: "Try another seller" }), supportId);
    await expect(asOrg(orgId, (ctx) => cancelUnsourced(ctx, { orderItemId: id }), supportId)).rejects.toThrow(ServiceError);
    expect((await row(id)).status).toBe("to_buy");
  });

  it("can't decide on another Store's item", async () => {
    const id = await placeLine(1);
    await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id }], reason: "other" }));
    await expect(asOrg(otherOrgId, (ctx) => cancelUnsourced(ctx, { orderItemId: id }), supportId)).rejects.toThrow(ServiceError);
    expect((await row(id)).status).toBe("unsourced");
  });
});

describe("undoUnsourced", () => {
  it("puts a mis-tapped hand-over back, but only for whoever made it", async () => {
    const id = await placeLine(2);
    await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id }], reason: "sold_out", note: "oops" }));

    await expect(asOrg(orgId, (ctx) => undoUnsourced(ctx, { orderItemIds: [id] }), supportId)).rejects.toThrow(ServiceError);
    expect((await row(id)).status).toBe("unsourced");

    expect(await asOrg(orgId, (ctx) => undoUnsourced(ctx, { orderItemIds: [id] }))).toBe(1);
    const r = await row(id);
    expect(r.status).toBe("to_buy");
    expect(r.unsourcedReason).toBeNull();
    expect(r.unsourcedNote).toBeNull();
  });

  it("is too late once the window has passed", async () => {
    const id = await placeLine(1);
    await asOrg(orgId, (ctx) => markUnsourced(ctx, { lines: [{ orderItemId: id }], reason: "sold_out" }));
    await asOrg(orgId, ({ tx }) => tx.update(orderItems).set({ unsourcedAt: new Date(Date.now() - 10 * 60 * 1000) }).where(eq(orderItems.id, id)));
    await expect(asOrg(orgId, (ctx) => undoUnsourced(ctx, { orderItemIds: [id] }))).rejects.toThrow("Too late to undo");
  });
});
