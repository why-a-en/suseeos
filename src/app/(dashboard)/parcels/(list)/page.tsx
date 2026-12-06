import { and, asc, eq, gte, ilike, inArray, lte, or } from "drizzle-orm";
import { withCurrentOrganization } from "@/lib/tenancy";
import { resolveDateWindow } from "@/lib/date-range";
import { escapeLike } from "@/lib/escape-like";
import { orderItems, orders, products, customers, orderItemModifiers, modifierOptions } from "@/db/schema";
import { ParcelsView, type ParcelItem, type ParcelStage } from "../parcels-view";

const STAGES = ["purchased", "received", "packed"] as const;

type ParcelsSearchParams = {
  status?: string;
  q?: string;
  range?: string;
  from?: string;
  to?: string;
};

// The Support Agent's view of what's arrived and needs packing (docs/PRD.md
// §6.4) — deliberately separate from the full Order log, since "what needs
// packing today" is a different question from "what did we log today."
//
// Three filters, all applied in SQL from the URL, same contract as the Order
// log so staff learn one toolbar:
//   ?status=              the item's stage (purchased | received | packed;
//                         absent = all three)
//   ?q=                   customer name or phone
//   ?range= / ?from=&to=  the ORDER date (orders.created_at) — the date the
//                         Order log filters on, so "Today" means the same
//                         thing on both screens. Deliberately not the stage
//                         timestamps: an item ordered last week that arrived
//                         this morning is not a "Today" parcel.
export default async function ParcelsPage({ searchParams }: { searchParams: Promise<ParcelsSearchParams> }) {
  const params = await searchParams;
  const status =
    params.status && (STAGES as readonly string[]).includes(params.status) ? (params.status as ParcelStage) : null;
  const statusFilter: readonly ParcelStage[] = status ? [status] : STAGES;
  // All, unlike the Order log's Today: this is a work queue, and an item
  // ordered a month ago that's still waiting to be packed is exactly the one
  // that mustn't vanish from a fresh visit.
  const dateWindow = resolveDateWindow(params, undefined, "all");
  const q = (params.q ?? "").trim();

  const items: ParcelItem[] = await withCurrentOrganization(async ({ organizationId, tx }) => {
    const pattern = `%${escapeLike(q)}%`;
    const rows = await tx
      .select({
        id: orderItems.id,
        orderId: orderItems.orderId,
        quantity: orderItems.quantity,
        status: orderItems.status,
        productName: products.name,
        customerName: customers.name,
      })
      .from(orderItems)
      .innerJoin(products, eq(products.id, orderItems.productId))
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .where(
        and(
          eq(orderItems.organizationId, organizationId),
          inArray(orderItems.status, statusFilter),
          ...(dateWindow.from ? [gte(orders.createdAt, dateWindow.from)] : []),
          ...(dateWindow.to ? [lte(orders.createdAt, dateWindow.to)] : []),
          ...(q ? [or(ilike(customers.name, pattern), ilike(customers.phone, pattern))] : []),
        ),
      )
      .orderBy(asc(orderItems.createdAt));

    const itemIds = rows.map((r) => r.id);
    const selections =
      itemIds.length === 0
        ? []
        : await tx
            .select({ orderItemId: orderItemModifiers.orderItemId, value: modifierOptions.value })
            .from(orderItemModifiers)
            .innerJoin(modifierOptions, eq(modifierOptions.id, orderItemModifiers.modifierOptionId))
            .where(inArray(orderItemModifiers.orderItemId, itemIds));
    const selectionsByItem = new Map<string, string[]>();
    for (const s of selections) {
      const list = selectionsByItem.get(s.orderItemId) ?? [];
      list.push(s.value);
      selectionsByItem.set(s.orderItemId, list);
    }

    return rows.map((r) => ({
      ...r,
      status: r.status as ParcelStage,
      selection: selectionsByItem.get(r.id) ?? [],
    }));
  });

  return <ParcelsView items={items} status={status ?? "all"} window={dateWindow} />;
}
