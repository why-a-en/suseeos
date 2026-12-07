import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { resolveDateWindow } from "@/lib/date-range";
import { listPurchases } from "../query";
import { PurchasesView } from "../purchases-view";

// Every recorded checkout, newest first: what was spent, when, by whom, and
// which still lack an invoice photo (docs/adr/0011-purchase-records.md).
// A Home shortcut for both the Supplier and the Admin; Support doesn't buy.
// Search is client-side over the fetched window, as on the Purchase Queue.
export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const user = await requireUser();
  if (user.role === "support_agent") redirect("/home");

  const params = await searchParams;
  // Last 30 days by default: enough to find last week's checkout without
  // loading the Store's whole history on every visit.
  const dateWindow = resolveDateWindow(params, undefined, "30d");

  const rows = await withCurrentOrganization(({ organizationId, tx }) => listPurchases(tx, organizationId, dateWindow));

  return <PurchasesView purchases={rows} window={dateWindow} />;
}
