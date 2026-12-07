import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { resolveDateWindow } from "@/lib/date-range";
import { todayInRoleTimezone } from "@/lib/timezone";
import { isUuid } from "@/lib/uuid";
import { loadPurchaseGroups, windowQuery } from "../query";
import { RecordPurchaseView } from "./record-purchase-view";

// The record step behind the Purchase Queue's "Record purchase": the
// Products picked on the queue (?p=id,id), each with how many were actually
// bought, then the checkout itself — total, invoice, platform, day. Reads
// the same lines the cards showed — same query, same date window, carried
// over in the URL — so what's confirmed is what was picked. Products with
// nothing left to buy (bought from another device meanwhile) just drop out;
// if none are left the view says so rather than 404ing: the link was valid
// a moment ago. See docs/adr/0011-purchase-records.md.
export default async function RecordPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; range?: string; from?: string; to?: string }>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const backHref = `/purchase-queue${windowQuery(query)}`;
  if (user.role === "support_agent") redirect("/home");

  const productIds = [...new Set((query.p ?? "").split(",").filter(isUuid))];
  if (productIds.length === 0) redirect(backHref);
  const dateWindow = resolveDateWindow(query);

  const groups = await withCurrentOrganization(({ organizationId, tx }) =>
    loadPurchaseGroups(tx, organizationId, dateWindow, productIds),
  );
  // Keep the order they were picked in.
  groups.sort((a, b) => productIds.indexOf(a.productId) - productIds.indexOf(b.productId));

  // Keyed on the lines, so a re-render after another device's change
  // starts the steppers from the new numbers instead of stale ones.
  const key = groups.flatMap((g) => g.breakdown.map((l) => `${l.orderItemId}:${l.qty}`)).join(",") || "none";
  return <RecordPurchaseView key={key} groups={groups} backHref={backHref} today={todayInRoleTimezone(user.role)} />;
}
