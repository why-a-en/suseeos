import { and, count, eq, max, ne, or, sql } from "drizzle-orm";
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
 * A phone number in one comparable form: digits only, with Myanmar's
 * international prefix folded back to the local 0 ("+95 9 7812 3456",
 * "959781234560" and "09 7812 3456" all become "0978123456…"). Returns ""
 * when there are no digits to compare.
 */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("95") && digits.length > 9) return `0${digits.slice(2)}`;
  if (digits.startsWith("9") && !digits.startsWith("09") && digits.length >= 8 && digits.length <= 10) return `0${digits}`;
  return digits;
}

/** A name in one comparable form: trimmed, single-spaced, lower case. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export type SameCustomer = {
  id: string;
  name: string;
  phone: string;
  address: string | null;
  /** Phone is the stronger signal (two people can share a name), so a phone
   *  match wins when both match, and phone matches sort first. */
  matchedOn: "phone" | "name";
  orderCount: number;
  lastOrderAt: Date | null;
};

/**
 * Existing Customers who might be the person about to be created: the same
 * name (ignoring case and spacing) or the same phone (ignoring formatting
 * and the +95 prefix). Asked before creating, so Support can pick the
 * existing record instead of splitting one person's history across two.
 * Phone matches first, then by most recent order. Asked again when an edit
 * changes a name or phone, with the edited Customer excluded.
 */
export async function findSameCustomers(
  ctx: ServiceContext,
  input: { name: string; phone: string; /** The Customer being edited, so it never matches itself. */ excludeId?: string },
): Promise<SameCustomer[]> {
  const name = normalizeName(input.name);
  const phone = normalizePhone(input.phone);
  // The last 7 digits narrow the candidates in SQL whatever prefix a stored
  // number was typed with; the exact comparison happens below.
  const tail = phone.length >= 7 ? phone.slice(-7) : null;
  if (!name && !tail) return [];

  const candidates = await ctx.tx
    .select({
      id: customers.id,
      name: customers.name,
      phone: customers.phone,
      address: customers.address,
      orderCount: count(orders.id),
      lastOrderAt: max(orders.createdAt),
    })
    .from(customers)
    .leftJoin(orders, eq(orders.customerId, customers.id))
    .where(
      and(
        eq(customers.organizationId, ctx.organizationId),
        input.excludeId ? ne(customers.id, input.excludeId) : undefined,
        or(
          name ? sql`lower(regexp_replace(trim(${customers.name}), '\\s+', ' ', 'g')) = ${name}` : undefined,
          tail ? sql`regexp_replace(${customers.phone}, '\\D', '', 'g') like ${`%${tail}`}` : undefined,
        ),
      ),
    )
    .groupBy(customers.id)
    .limit(20);

  const matches: SameCustomer[] = [];
  for (const c of candidates) {
    const matchedOn = phone && normalizePhone(c.phone) === phone ? "phone" : name && normalizeName(c.name) === name ? "name" : null;
    if (matchedOn) matches.push({ ...c, matchedOn, orderCount: Number(c.orderCount) });
  }
  return matches.sort(
    (a, b) =>
      (a.matchedOn === "phone" ? 0 : 1) - (b.matchedOn === "phone" ? 0 : 1) ||
      (b.lastOrderAt?.getTime() ?? 0) - (a.lastOrderAt?.getTime() ?? 0),
  );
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
