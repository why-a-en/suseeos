import { and, asc, eq, gte, ilike, inArray, lte, or } from "drizzle-orm";
import { withCurrentOrganization } from "@/lib/tenancy";
import { resolveDateWindow } from "@/lib/date-range";
import { escapeLike } from "@/lib/escape-like";
import { orderItems, orders, products, customers, orderItemModifiers, modifierOptions } from "@/db/schema";
import { loadSiblings } from "@/services/parcels";
import { readinessHint, readinessOf } from "@/lib/order-readiness";
import { ParcelsView, type ParcelItem, type ParcelStage, type ReadyFilter } from "../parcels-view";

const STAGES = ["purchased", "received", "packed"] as const;

type ParcelsSearchParams = {
  status?: string;
  q?: string;
  range?: string;
  from?: string;
  to?: string;
  ready?: string;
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
//   ?ready=               Packed stage only: ready | waiting — whether the
//                         item's whole Order can be sent (ADR-0009). Derived
//                         from the Order's other items, so it's applied
//                         after the query, not in SQL; the counts on the
//                         chips need the unfiltered packed rows anyway.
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
  const ready: ReadyFilter =
    status === "packed" && (params.ready === "ready" || params.ready === "waiting") ? params.ready : "all";

  const all: ParcelItem[] = await withCurrentOrganization(async (ctx) => {
    const { organizationId, tx } = ctx;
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

    // Readiness only for packed rows — it's the question "can this go out?",
    // which an item still being received or packed isn't asking yet.
    const siblings = await loadSiblings(
      ctx,
      rows.filter((r) => r.status === "packed").map((r) => r.orderId),
    );

    return rows.map((r) => {
      const readiness = r.status === "packed" ? readinessOf(siblings.get(r.orderId) ?? []) : null;
      return {
        ...r,
        status: r.status as ParcelStage,
        selection: selectionsByItem.get(r.id) ?? [],
        ready: readiness?.ready ?? null,
        hint: readiness ? readinessHint(readiness) : null,
      };
    });
  });

  const packed = all.filter((i) => i.status === "packed");
  const readyCounts = { ready: packed.filter((i) => i.ready).length, waiting: packed.filter((i) => !i.ready).length };
  const items = ready === "all" ? all : all.filter((i) => (ready === "ready" ? i.ready : i.ready === false));

  return (
    <ParcelsView items={items} status={status ?? "all"} window={dateWindow} ready={ready} readyCounts={readyCounts} />
  );
}
