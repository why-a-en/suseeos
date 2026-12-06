import { and, count, eq } from "drizzle-orm";
import { customers, orders } from "@/db/schema";
import { ServiceError, type AppRole, type ServiceContext } from "./types";

// Customer writes. No `next/*` imports — see ./types.ts.

export type NewCustomer = { id: string; name: string; phone: string };

/**
 * Who may edit or delete an existing Customer: the people who talk to them
 * (Support Agents) and Admins, whose access is a superset. A Supplier only
 * ever sees a Customer as the name on an Order Item they're buying for.
 * Creating one is not gated here — the order wizard is already closed to
 * Suppliers, and that's the only place they'd create one from.
 */
export function canManageCustomers(role: AppRole): boolean {
  return role === "admin" || role === "support_agent";
}

/** Trims and checks the three fields every Customer write requires. */
function cleanFields(input: { name: string; phone: string; address: string }) {
  const name = input.name.trim();
  const phone = input.phone.trim();
  const address = input.address.trim();

  if (!name) throw new ServiceError("Name is required.");
  if (!phone) throw new ServiceError("Phone number is required.");
  if (!address) throw new ServiceError("Address is required.");

  return { name, phone, address };
}

/**
 * Creates a Customer, typically inline mid-wizard (PRD §7.1 step 2: "search
 * for the Customer, or creates them, if new"). Returns the new row so the
 * caller can select it and move on without a page round-trip.
 *
 * All three fields are required here even though `address` is nullable in
 * the schema — that nullability exists only for a handful of test customers
 * predating the field. Address is what lets a Completed item actually get
 * shipped, so nothing created from now on should be missing it.
 */
export async function createCustomer(
  ctx: ServiceContext,
  input: { name: string; phone: string; address: string },
): Promise<NewCustomer> {
  const { name, phone, address } = cleanFields(input);

  const [row] = await ctx.tx
    .insert(customers)
    .values({ organizationId: ctx.organizationId, name, phone, address })
    .returning({ id: customers.id, name: customers.name, phone: customers.phone });

  return row;
}

/**
 * Edits a Customer's name, phone and address. Same rules as creating one —
 * and an edit is the natural moment to fill in the address on one of the old
 * test customers that predate the field, so it's required here too.
 */
export async function updateCustomer(
  ctx: ServiceContext,
  input: { customerId: string; name: string; phone: string; address: string },
): Promise<NewCustomer> {
  const fields = cleanFields(input);

  const [row] = await ctx.tx
    .update(customers)
    .set(fields)
    .where(and(eq(customers.id, input.customerId), eq(customers.organizationId, ctx.organizationId)))
    .returning({ id: customers.id, name: customers.name, phone: customers.phone });

  if (!row) throw new ServiceError("That customer no longer exists.");
  return row;
}

/**
 * Deletes a Customer — but only one nobody has logged an Order for.
 *
 * An Order is the record of what a Customer asked for, and its items may
 * already be bought, in transit or shipped; deleting the Customer would mean
 * deleting that history with them (orders.customer_id has no cascade, on
 * purpose). So a Customer with any Order — draft or placed — is refused.
 * What's left to delete is the case this exists for: a duplicate or a typo
 * caught before anything was ordered against it.
 */
export async function deleteCustomer(
  ctx: ServiceContext,
  input: { customerId: string },
): Promise<{ name: string }> {
  const [customer] = await ctx.tx
    .select({ name: customers.name })
    .from(customers)
    .where(and(eq(customers.id, input.customerId), eq(customers.organizationId, ctx.organizationId)))
    .limit(1);
  if (!customer) throw new ServiceError("That customer no longer exists.");

  const [{ orderCount }] = await ctx.tx
    .select({ orderCount: count() })
    .from(orders)
    .where(and(eq(orders.customerId, input.customerId), eq(orders.organizationId, ctx.organizationId)));

  if (orderCount > 0) {
    throw new ServiceError(
      `${customer.name} has ${orderCount} order${orderCount === 1 ? "" : "s"}, so they can't be deleted.`,
    );
  }

  await ctx.tx
    .delete(customers)
    .where(and(eq(customers.id, input.customerId), eq(customers.organizationId, ctx.organizationId)));

  return customer;
}
