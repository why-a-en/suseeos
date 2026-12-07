import { notFound } from "next/navigation";
import { withCurrentOrganization } from "@/lib/tenancy";
import { resolveDateWindow } from "@/lib/date-range";
import { isUuid } from "@/lib/uuid";
import { loadPurchaseGroups, windowQuery } from "../query";
import { ConfirmPurchaseView } from "./confirm-purchase-view";

// The confirm step behind a Purchase Queue card's "Mark purchased". Reads
// the same lines the card showed — same query, same date window, carried
// over in the URL — so the total being confirmed is the total that was
// tapped. A product with nothing pending left (bought from another device
// meanwhile) renders an empty state rather than a 404: the link was valid a
// moment ago.
export default async function ConfirmPurchasePage({
  params,
  searchParams,
}: {
  params: Promise<{ productId: string }>;
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const { productId } = await params;
  if (!isUuid(productId)) notFound();
  const query = await searchParams;
  const dateWindow = resolveDateWindow(query);

  const [group] = await withCurrentOrganization(({ organizationId, tx }) =>
    loadPurchaseGroups(tx, organizationId, dateWindow, productId),
  );

  // Keyed on the lines, so a re-render after another device's change
  // starts the steppers from the new numbers instead of stale ones.
  const key = group ? group.breakdown.map((l) => `${l.orderItemId}:${l.qty}`).join(",") : "none";
  return <ConfirmPurchaseView key={key} group={group ?? null} backHref={`/purchase-queue${windowQuery(query)}`} />;
}
