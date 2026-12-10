import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import {
  customers,
  modifierOptions,
  modifiers,
  orderItemModifiers,
  orderItems,
  orders,
  organizations,
  productCombinations,
  productSourceLinks,
  productTags,
  products,
  tags,
  users,
} from "@/db/schema";
import {
  loadCombinationOverrides,
  loadModifierGroups,
  loadProductTags,
  loadSourceLinks,
  loadStoreTags,
  saveProduct,
  type SaveProductInput,
} from "@/services/products";
import { saveOrder } from "@/services/orders";
import { ServiceError, type ServiceContext } from "@/services/types";

const TAG = `products-${Date.now()}`;

let orgId: string;
let otherOrgId: string;
let userId: string;
let customerId: string;

function asOrg<T>(org: string, fn: (ctx: ServiceContext) => Promise<T>) {
  return withOrganizationScope(org, (tx) => fn({ organizationId: org, userId, tx }));
}

const base = (overrides: Partial<SaveProductInput>): SaveProductInput => ({
  name: `${TAG} hoodie`,
  price: "15000",
  modifiers: [],
  combinations: [],
  sourceLinks: [],
  imageUrls: [],
  ...overrides,
});

beforeAll(async () => {
  const [org] = await db.insert(organizations).values({ name: `${TAG}-org`, slug: `${TAG}-org` }).returning();
  const [other] = await db.insert(organizations).values({ name: `${TAG}-other`, slug: `${TAG}-other` }).returning();
  orgId = org.id;
  otherOrgId = other.id;
  const [user] = await db.insert(users).values({ name: `${TAG} agent`, email: `${TAG}@products.test` }).returning();
  userId = user.id;
  await asOrg(orgId, async ({ tx }) => {
    const [customer] = await tx
      .insert(customers)
      .values({ organizationId: orgId, name: `${TAG}-customer`, phone: "0900000001" })
      .returning();
    customerId = customer.id;
  });
});

afterAll(async () => {
  for (const org of [orgId, otherOrgId]) {
    await withOrganizationScope(org, async (tx) => {
      const owned = await tx.select({ id: orders.id }).from(orders).where(eq(orders.organizationId, org));
      const orderIds = owned.map((o) => o.id);
      if (orderIds.length) {
        const items = await tx.select({ id: orderItems.id }).from(orderItems).where(inArray(orderItems.orderId, orderIds));
        const itemIds = items.map((i) => i.id);
        if (itemIds.length) {
          await tx.delete(orderItemModifiers).where(inArray(orderItemModifiers.orderItemId, itemIds));
          await tx.delete(orderItems).where(inArray(orderItems.id, itemIds));
        }
        await tx.delete(orders).where(inArray(orders.id, orderIds));
      }
      // Combinations, Source Links and attachments cascade with the product.
      await tx.delete(products).where(eq(products.organizationId, org));
      await tx.delete(modifierOptions).where(eq(modifierOptions.organizationId, org));
      await tx.delete(modifiers).where(eq(modifiers.organizationId, org));
      await tx.delete(tags).where(eq(tags.organizationId, org));
      await tx.delete(customers).where(eq(customers.organizationId, org));
    });
  }
  await db.delete(users).where(eq(users.id, userId));
  await db.delete(organizations).where(inArray(organizations.id, [orgId, otherOrgId]));
});

describe("saveProduct — store Modifiers", () => {
  it("reuses a Modifier with the same name instead of failing on the unique name", async () => {
    const first = await asOrg(orgId, (ctx) =>
      saveProduct(ctx, base({ name: `${TAG} tee`, modifiers: [{ name: "Colour", values: ["Black", "White"] }] })),
    );
    // Typed again, differently cased, with one new Option.
    const second = await asOrg(orgId, (ctx) =>
      saveProduct(ctx, base({ name: `${TAG} cap`, modifiers: [{ name: " colour ", values: ["black", "Red"] }] })),
    );

    expect(second.modifierGroups[0].id).toBe(first.modifierGroups[0].id);
    // "black" matched the existing "Black"; "Red" joined the store's list.
    expect(second.modifierGroups[0].options.map((o) => o.value)).toEqual(["Black", "Red"]);
    expect(second.modifierGroups[0].options[0].id).toBe(first.modifierGroups[0].options[0].id);

    const store = await asOrg(orgId, ({ tx }) => tx.select().from(modifiers).where(eq(modifiers.organizationId, orgId)));
    expect(store.filter((m) => m.name.toLowerCase() === "colour")).toHaveLength(1);
  });
});

describe("saveProduct — Combination prices", () => {
  it("stores only the Combinations that differ from the base price", async () => {
    const saved = await asOrg(orgId, (ctx) =>
      saveProduct(
        ctx,
        base({
          modifiers: [
            { name: "Colour", values: ["Black", "White"] },
            { name: "Size", values: ["M", "XL"] },
          ],
          combinations: [
            { values: ["Black", "XL"], price: "17,000", isSold: true },
            { values: ["White", "M"], price: "15000", isSold: true }, // same as base: dropped
            { values: ["White", "XL"], price: null, isSold: false },
          ],
        }),
      ),
    );

    const overrides = await asOrg(orgId, ({ tx }) => loadCombinationOverrides(tx, [saved.productId]));
    const rows = [...(overrides.get(saved.productId)?.values() ?? [])];
    expect(rows).toHaveLength(2);
    expect(rows).toContainEqual({ price: "17000.00", isSold: true });
    expect(rows).toContainEqual({ price: null, isSold: false });
  });

  it("snapshots each Order Item's Combination price, and refuses one that isn't sold", async () => {
    const saved = await asOrg(orgId, (ctx) =>
      saveProduct(
        ctx,
        base({
          name: `${TAG} jacket`,
          modifiers: [{ name: "Size", values: ["M", "XL"] }],
          combinations: [
            { values: ["XL"], price: "18000", isSold: true },
            { values: ["M"], price: null, isSold: true },
          ],
        }),
      ),
    );
    const [m, xl] = saved.modifierGroups[0].options;

    const { orderId } = await asOrg(orgId, (ctx) =>
      saveOrder(ctx, {
        source: "facebook",
        customerId,
        place: true,
        items: [
          { productId: saved.productId, modifierOptionIds: [xl.id], quantity: 2 },
          { productId: saved.productId, modifierOptionIds: [m.id], quantity: 1 },
        ],
      }),
    );
    const lines = await asOrg(orgId, ({ tx }) =>
      tx.select({ unitPrice: orderItems.unitPrice, quantity: orderItems.quantity }).from(orderItems).where(eq(orderItems.orderId, orderId)),
    );
    expect(lines).toContainEqual({ unitPrice: "18000.00", quantity: 2 });
    expect(lines).toContainEqual({ unitPrice: "15000.00", quantity: 1 });

    // Repricing later doesn't rewrite the order already taken.
    await asOrg(orgId, (ctx) =>
      saveProduct(ctx, base({ productId: saved.productId, name: `${TAG} jacket`, price: "20000", modifiers: [{ name: "Size", values: ["M", "XL"] }], combinations: [{ values: ["M"], price: null, isSold: false }] })),
    );
    const after = await asOrg(orgId, ({ tx }) =>
      tx.select({ unitPrice: orderItems.unitPrice }).from(orderItems).where(eq(orderItems.orderId, orderId)),
    );
    expect(after.map((l) => l.unitPrice).sort()).toEqual(["15000.00", "18000.00"]);

    await expect(
      asOrg(orgId, (ctx) =>
        saveOrder(ctx, { source: "facebook", customerId, place: true, items: [{ productId: saved.productId, modifierOptionIds: [m.id], quantity: 1 }] }),
      ),
    ).rejects.toThrow(ServiceError);
  });

  it("won't save a product with every Combination switched off", async () => {
    await expect(
      asOrg(orgId, (ctx) =>
        saveProduct(
          ctx,
          base({
            name: `${TAG} nothing`,
            modifiers: [{ name: "Size", values: ["M"] }],
            combinations: [{ values: ["M"], price: null, isSold: false }],
          }),
        ),
      ),
    ).rejects.toThrow(/at least one on sale/);
  });
});

describe("saveProduct — Source Links", () => {
  it("keeps several links, two on the same shop, each with its own note", async () => {
    const saved = await asOrg(orgId, (ctx) =>
      saveProduct(
        ctx,
        base({
          name: `${TAG} linked`,
          sourceLinks: [
            { url: "https://www.lazada.com.my/products/a-i1.html", note: "DenimCo Official" },
            { url: "https://www.lazada.com.my/products/b-i2.html", note: "" },
            { url: "https://shop.tiktok.com/view/product/3" },
          ],
        }),
      ),
    );
    const links = await asOrg(orgId, ({ tx }) => loadSourceLinks(tx, [saved.productId]));
    expect(links.get(saved.productId)).toEqual([
      { url: "https://www.lazada.com.my/products/a-i1.html", note: "DenimCo Official" },
      { url: "https://www.lazada.com.my/products/b-i2.html", note: null },
      { url: "https://shop.tiktok.com/view/product/3", note: null },
    ]);
  });

  it("refuses the exact same link twice, and anything that isn't a web link", async () => {
    const url = "https://www.lazada.com.my/products/same-i9.html";
    await expect(
      asOrg(orgId, (ctx) => saveProduct(ctx, base({ name: `${TAG} dup`, sourceLinks: [{ url }, { url }] }))),
    ).rejects.toThrow(/twice/);
    await expect(
      asOrg(orgId, (ctx) => saveProduct(ctx, base({ name: `${TAG} bad`, sourceLinks: [{ url: "javascript:alert(1)" }] }))),
    ).rejects.toThrow(ServiceError);
  });

  it("replaces the links and attachments wholesale on edit", async () => {
    const saved = await asOrg(orgId, (ctx) =>
      saveProduct(ctx, base({ name: `${TAG} edit`, sourceLinks: [{ url: "https://a.example/1" }], modifiers: [{ name: "Size", values: ["S", "M"] }] })),
    );
    await asOrg(orgId, (ctx) =>
      saveProduct(ctx, base({ productId: saved.productId, name: `${TAG} edit`, sourceLinks: [{ url: "https://b.example/2" }], modifiers: [] })),
    );
    const [links, groups] = await asOrg(orgId, ({ tx }) =>
      Promise.all([loadSourceLinks(tx, [saved.productId]), loadModifierGroups(tx, [saved.productId])]),
    );
    expect(links.get(saved.productId)?.map((l) => l.url)).toEqual(["https://b.example/2"]);
    expect(groups.get(saved.productId)).toBeUndefined();
  });
});

describe("saveProduct — Tags", () => {
  it("reuses a store Tag whatever its case, and drops a repeat on one product", async () => {
    const first = await asOrg(orgId, (ctx) => saveProduct(ctx, base({ name: `${TAG} serum`, tags: ["Skincare", "Korean"] })));
    const second = await asOrg(orgId, (ctx) =>
      saveProduct(ctx, base({ name: `${TAG} toner`, tags: [" skincare ", "SKINCARE", "Gift"] })),
    );
    const [byProduct, store] = await asOrg(orgId, ({ tx }) =>
      Promise.all([loadProductTags(tx, [first.productId, second.productId]), loadStoreTags(tx, orgId)]),
    );
    expect(byProduct.get(first.productId)).toEqual(["Korean", "Skincare"]);
    expect(byProduct.get(second.productId)).toEqual(["Gift", "Skincare"]);
    // One "Skincare", on both products, so it leads the suggestions.
    expect(store[0]).toBe("Skincare");
    expect(store.filter((t) => t.toLowerCase() === "skincare")).toHaveLength(1);
  });

  it("replaces the Tags on edit, and leaves them alone when none are sent", async () => {
    const saved = await asOrg(orgId, (ctx) => saveProduct(ctx, base({ name: `${TAG} mask`, tags: ["Skincare", "Gift"] })));
    await asOrg(orgId, (ctx) => saveProduct(ctx, base({ productId: saved.productId, name: `${TAG} mask`, tags: ["Haircare"] })));
    const afterEdit = await asOrg(orgId, ({ tx }) => loadProductTags(tx, [saved.productId]));
    expect(afterEdit.get(saved.productId)).toEqual(["Haircare"]);

    // The order wizard's quick path sends no `tags` at all.
    await asOrg(orgId, (ctx) => saveProduct(ctx, base({ productId: saved.productId, name: `${TAG} mask 2` })));
    const untouched = await asOrg(orgId, ({ tx }) => loadProductTags(tx, [saved.productId]));
    expect(untouched.get(saved.productId)).toEqual(["Haircare"]);

    await asOrg(orgId, (ctx) => saveProduct(ctx, base({ productId: saved.productId, name: `${TAG} mask`, tags: [] })));
    const cleared = await asOrg(orgId, ({ tx }) => loadProductTags(tx, [saved.productId]));
    expect(cleared.has(saved.productId)).toBe(false);
  });

  it("refuses an overlong tag", async () => {
    await expect(
      asOrg(orgId, (ctx) => saveProduct(ctx, base({ name: `${TAG} long`, tags: ["x".repeat(41)] }))),
    ).rejects.toBeInstanceOf(ServiceError);
  });
});

describe("tenant isolation", () => {
  it("keeps each Store's Tags to itself, even with the same name", async () => {
    const mine = await asOrg(orgId, (ctx) => saveProduct(ctx, base({ name: `${TAG} tagged`, tags: ["Shared name"] })));
    const theirs = await asOrg(otherOrgId, (ctx) => saveProduct(ctx, base({ name: `${TAG} tagged`, tags: ["Shared name"] })));
    const [seenTags, seenLinks, theirStore] = await asOrg(otherOrgId, ({ tx }) =>
      Promise.all([
        tx.select().from(tags).where(eq(tags.organizationId, orgId)),
        tx.select().from(productTags).where(eq(productTags.productId, mine.productId)),
        loadStoreTags(tx, otherOrgId),
      ]),
    );
    expect(seenTags).toEqual([]);
    expect(seenLinks).toEqual([]);
    expect(theirStore).toEqual(["Shared name"]);
    expect(theirs.productId).not.toBe(mine.productId);
  });

  it("hides one Store's Combinations and Source Links from another", async () => {
    const saved = await asOrg(orgId, (ctx) =>
      saveProduct(
        ctx,
        base({
          name: `${TAG} private`,
          sourceLinks: [{ url: "https://private.example/x" }],
          modifiers: [{ name: "Size", values: ["M", "L"] }],
          combinations: [{ values: ["L"], price: "99", isSold: true }],
        }),
      ),
    );
    const seen = await asOrg(otherOrgId, ({ tx }) =>
      Promise.all([
        tx.select().from(productCombinations).where(eq(productCombinations.productId, saved.productId)),
        tx.select().from(productSourceLinks).where(eq(productSourceLinks.productId, saved.productId)),
      ]),
    );
    expect(seen).toEqual([[], []]);
  });
});
