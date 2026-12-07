import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import { customers, orders, organizations, users } from "@/db/schema";
import { createCustomer, deleteCustomer, updateCustomer } from "@/services/customers";
import { ServiceError, type ServiceContext } from "@/services/types";

// ADR-0005 Phase 2: a Customer is one record per person per tenant. Phase 3
// then removed the Store sub-layer entirely, so there is no longer a
// "which Store were they at" question to ask at all — this file just covers
// createCustomer's own validation now; tests/tenant-isolation.test.ts covers
// the Organization wall.

const TAG = `customers-${Date.now()}`;

let orgId: string;
let userId: string;

function asOrg<T>(fn: (ctx: ServiceContext) => Promise<T>) {
  return withOrganizationScope(orgId, (tx) => fn({ organizationId: orgId, userId, tx }));
}

beforeAll(async () => {
  const [org] = await db
    .insert(organizations)
    .values({ name: `${TAG}-org`, slug: `${TAG}-org` })
    .returning({ id: organizations.id });
  orgId = org.id;

  const [user] = await db
    .insert(users)
    .values({ name: `${TAG} agent`, email: `${TAG}@customers.test` })
    .returning({ id: users.id });
  userId = user.id;
});

afterAll(async () => {
  await withOrganizationScope(orgId, (tx) => tx.delete(orders).where(eq(orders.organizationId, orgId)));
  await withOrganizationScope(orgId, (tx) => tx.delete(customers).where(eq(customers.organizationId, orgId)));
  await db.delete(users).where(eq(users.id, userId));
  await db.delete(organizations).where(inArray(organizations.id, [orgId]));
});

describe("createCustomer", () => {
  it("creates a customer scoped to the caller's Store", async () => {
    const customer = await asOrg((ctx) =>
      createCustomer(ctx, { name: `${TAG}-new`, phone: "0911111111", address: "1 Main St" }),
    );
    expect(customer.name).toBe(`${TAG}-new`);

    const [row] = await asOrg(({ tx }) => tx.select().from(customers).where(eq(customers.id, customer.id)));
    expect(row.organizationId).toBe(orgId);
  });

  it("still validates name, phone and address", async () => {
    await expect(
      asOrg((ctx) => createCustomer(ctx, { name: "", phone: "0900000000", address: "x" })),
    ).rejects.toThrow(ServiceError);
  });
});

describe("updateCustomer", () => {
  it("rewrites name, phone and address, trimmed", async () => {
    const { id } = await asOrg((ctx) =>
      createCustomer(ctx, { name: `${TAG}-edit`, phone: "0922222222", address: "2 Main St" }),
    );
    await asOrg((ctx) =>
      updateCustomer(ctx, { customerId: id, name: ` ${TAG}-edited `, phone: "0933333333", address: "3 Side St" }),
    );

    const [row] = await asOrg(({ tx }) => tx.select().from(customers).where(eq(customers.id, id)));
    expect(row).toMatchObject({ name: `${TAG}-edited`, phone: "0933333333", address: "3 Side St" });
  });

  it("requires an address, even for a customer that never had one", async () => {
    const { id } = await asOrg((ctx) =>
      createCustomer(ctx, { name: `${TAG}-noaddr`, phone: "0944444444", address: "x" }),
    );
    await expect(
      asOrg((ctx) => updateCustomer(ctx, { customerId: id, name: "A", phone: "09", address: "  " })),
    ).rejects.toThrow("Address is required.");
  });

  it("refuses a customer that doesn't exist", async () => {
    await expect(
      asOrg((ctx) =>
        updateCustomer(ctx, { customerId: crypto.randomUUID(), name: "A", phone: "09", address: "x" }),
      ),
    ).rejects.toThrow(ServiceError);
  });
});

describe("deleteCustomer", () => {
  it("deletes a customer nobody has ordered for", async () => {
    const { id } = await asOrg((ctx) =>
      createCustomer(ctx, { name: `${TAG}-dupe`, phone: "0955555555", address: "5 Main St" }),
    );
    await asOrg((ctx) => deleteCustomer(ctx, { customerId: id }));

    const rows = await asOrg(({ tx }) => tx.select().from(customers).where(eq(customers.id, id)));
    expect(rows).toHaveLength(0);
  });

  it("refuses a customer with an order, and keeps them", async () => {
    const { id } = await asOrg((ctx) =>
      createCustomer(ctx, { name: `${TAG}-buyer`, phone: "0966666666", address: "6 Main St" }),
    );
    await asOrg(({ tx }) =>
      tx.insert(orders).values({ organizationId: orgId, customerId: id, orderNumber: `T${Date.now()}`.slice(-6), createdBy: userId }),
    );

    await expect(asOrg((ctx) => deleteCustomer(ctx, { customerId: id }))).rejects.toThrow(
      `${TAG}-buyer has 1 order, so they can't be deleted.`,
    );
    const rows = await asOrg(({ tx }) => tx.select().from(customers).where(eq(customers.id, id)));
    expect(rows).toHaveLength(1);
  });
});
