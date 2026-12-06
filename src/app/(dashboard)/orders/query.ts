import "server-only";

import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { withCurrentOrganization } from "@/lib/tenancy";
import { escapeLike } from "@/lib/escape-like";
import { orders, orderItems, customers, users } from "@/db/schema";
import { orderProgress, orderStatusOf, type OrderStatus } from "@/lib/order-status";
import { orderStatusWhere } from "@/services/order-status";
import type { OrderRowData } from "./orders-view";
import type { WizardCustomer } from "./new-order-wizard";

/** One screenful. Small enough that the two follow-up queries below stay
 *  cheap, large enough that the common case (a day's orders) is one page. */
export const ORDERS_PAGE_SIZE = 30;

/** How many customers the order wizard's picker shows before you type. It
 *  matches the wizard's own browse cap — fetching more than it can display
 *  is just payload. */
export const CUSTOMER_BROWSE_LIMIT = 8;

/** How many a search returns. A picker is for choosing one, not for reading
 *  a report; past this the answer is "type more", not "scroll". */
export const CUSTOMER_SEARCH_LIMIT = 20;

/** Everything that narrows the log. Serialisable on purpose: the first page
 *  is built from searchParams on the server, and every later page comes back
 *  through a Server Action with this exact shape forwarded from the client,
 *  so the two can't drift into filtering differently. */
export interface OrdersFilters {
  /** ISO strings, not Dates — this crosses the Server Action boundary. */
  from: string | null;
  to: string | null;
  q: string;
  /** The Order's derived status (ADR-0010) — filtered in SQL, so paging
   *  and "no match" stay honest. */
  status: OrderStatus;
}

/** Keyset position: the last row of the page just returned.
 *
 *  Both halves are load-bearing. `createdAt` alone is not unique — two orders
 *  placed in the same tick share it — and a cursor on a non-unique column
 *  either skips rows (`<`) or repeats them (`<=`) at exactly the boundary
 *  where a page ends. Pairing it with the primary key makes the sort total,
 *  so every row has exactly one position in it. */
export interface OrdersCursor {
  createdAt: string;
  id: string;
}

export interface OrdersPage {
  rows: OrderRowData[];
  /** Null when this was the last page. Derived by asking for one row more
   *  than a page and seeing whether it arrived — cheaper and more honest
   *  than a COUNT per page, which would have to re-run the whole filter. */
  nextCursor: OrdersCursor | null;
}

/** Formatted here on the server rather than in the client component, so the
 *  two can't disagree: `toLocaleDateString` reads the runtime's locale and
 *  timezone, and letting the browser format an ISO string that the server
 *  already rendered is a textbook hydration mismatch. Same server-local-time
 *  caveat as home/page.tsx's "today" — there's no per-org timezone column
 *  on the schema yet.
 *
 *  This year's orders drop the year (a queue is mostly recent), older ones
 *  keep it so an archived order can't be misread as current. */
function formatOrderDate(date: Date): string {
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

/**
 * The first customers the order wizard offers, before anything is typed,
 * plus how many exist in total so the list can say what it is not showing.
 */
export async function fetchCustomerBrowse(): Promise<{ rows: WizardCustomer[]; total: number }> {
  return withCurrentOrganization(async ({ organizationId, tx }) => {
    const rows = await tx
      .select({ id: customers.id, name: customers.name, phone: customers.phone, address: customers.address })
      .from(customers)
      .where(eq(customers.organizationId, organizationId))
      .orderBy(asc(customers.name))
      .limit(CUSTOMER_BROWSE_LIMIT);

    const [totalRow] = await tx
      .select({ value: count() })
      .from(customers)
      .where(eq(customers.organizationId, organizationId));

    return { rows, total: totalRow?.value ?? rows.length };
  });
}

/**
 * Customer search for the order wizard's picker.
 *
 * This runs in SQL for the same reason the Order log's does. The wizard used
 * to be handed the first 200 customers and filter them in the browser, so the
 * 201st could not be found from the one screen whose entire job is finding a
 * customer — and the picker said nothing, it just showed no rows. Anyone
 * hitting it would reasonably conclude the customer didn't exist and create a
 * duplicate, which is the worst available outcome for a customer record.
 *
 * Name and phone both match, because the field says "Name or phone".
 */
export async function searchCustomers(query: string): Promise<WizardCustomer[]> {
  const q = query.trim();
  if (!q) return [];
  const pattern = `%${escapeLike(q)}%`;

  return withCurrentOrganization(async ({ organizationId, tx }) =>
    tx
      .select({ id: customers.id, name: customers.name, phone: customers.phone, address: customers.address })
      .from(customers)
      .where(
        and(
          eq(customers.organizationId, organizationId),
          or(ilike(customers.name, pattern), ilike(customers.phone, pattern)),
        ),
      )
      .orderBy(asc(customers.name))
      .limit(CUSTOMER_SEARCH_LIMIT),
  );
}

/**
 * One page of the Order log, filtered and keyset-paginated.
 *
 * Every filter is applied in SQL. Search and status used to be applied in the
 * browser over whatever the fixed `limit(50)` had returned, which meant
 * searching for a customer whose most recent order fell outside those 50 rows
 * answered "No match" — a wrong answer, delivered with no sign that anything
 * had been left out. Only the date window was ever a server filter, and the
 * comment explaining why (it has to be applied before the cap, or narrowing
 * the window would only ever look inside the newest page) is the same
 * argument for the other two.
 *
 * Scoped to the Organization — the tenant boundary, and (ADR-0005 Phase 3)
 * the only scope there is.
 */
export async function fetchOrdersPage(filters: OrdersFilters, cursor: OrdersCursor | null): Promise<OrdersPage> {
  const q = filters.q.trim();

  return withCurrentOrganization(async ({ organizationId, tx }) => {
    // Shared by the page query and the COUNT below, so the two can't filter
    // differently. The cursor comparison is page-only and stays out of here.
    const scope = and(
      eq(orders.organizationId, organizationId),
      ...(filters.from ? [gte(orders.createdAt, new Date(filters.from))] : []),
      ...(filters.to ? [lte(orders.createdAt, new Date(filters.to))] : []),
      orderStatusWhere(tx, filters.status),
      ...(q ? [ilike(customers.name, `%${escapeLike(q)}%`)] : []),
    );

    const where = and(
      scope,
      // Row-wise comparison rather than the expanded
      // `createdAt < x OR (createdAt = x AND id < y)`: they mean the same
      // thing, but Postgres can drive the composite index directly from this
      // form, and it can't always from the expanded one.
      ...(cursor
        ? [sql`(${orders.createdAt}, ${orders.id}) < (${new Date(cursor.createdAt)}::timestamptz, ${cursor.id}::uuid)`]
        : []),
    );

    const orderRows = await tx
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        customerId: orders.customerId,
        customerName: customers.name,
        customerPhone: customers.phone,
        customerAddress: customers.address,
        notes: orders.notes,
        createdAt: orders.createdAt,
        placedAt: orders.placedAt,
        creatorName: users.name,
      })
      .from(orders)
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .innerJoin(users, eq(users.id, orders.createdBy))
      .where(where)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      // One more than a page: its presence is what says "there is a next
      // page", and it's discarded below rather than shown.
      .limit(ORDERS_PAGE_SIZE + 1);

    const hasMore = orderRows.length > ORDERS_PAGE_SIZE;
    const pageRows = hasMore ? orderRows.slice(0, ORDERS_PAGE_SIZE) : orderRows;

    // Each row's own status and progress, from its items — one query for
    // the page, not one per row.
    const pageIds = pageRows.map((o) => o.id);
    const itemRows =
      pageIds.length === 0
        ? []
        : await tx
            .select({ orderId: orderItems.orderId, status: orderItems.status })
            .from(orderItems)
            .where(and(eq(orderItems.organizationId, organizationId), inArray(orderItems.orderId, pageIds)));
    const itemsByOrder = new Map<string, { status: string }[]>();
    for (const item of itemRows) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }

    const rows = pageRows.map((order): OrderRowData => {
      const items = itemsByOrder.get(order.id) ?? [];
      const status = orderStatusOf(order.placedAt !== null, items);
      return {
        id: order.id,
        orderNumber: order.orderNumber,
        customerName: order.customerName,
        createdAtLabel: formatOrderDate(order.createdAt),
        creatorName: order.creatorName,
        isDraft: order.placedAt === null,
        status,
        progress: status === "pending" ? orderProgress(items) : null,
      };
    });

    const last = pageRows.at(-1);
    return {
      rows,
      nextCursor: hasMore && last ? { createdAt: last.createdAt.toISOString(), id: last.id } : null,
    };
  });
}
