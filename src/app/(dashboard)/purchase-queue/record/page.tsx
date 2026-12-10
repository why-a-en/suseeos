import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { resolveDateWindow } from "@/lib/date-range";
import { draftPurchaseKey } from "@/lib/draft-purchase";
import { todayInRoleTimezone } from "@/lib/timezone";
import { loadPurchaseGroups, windowQuery } from "../query";
import { RecordPurchaseView } from "./record-purchase-view";

// The draft behind the Purchase Queue (docs/adr/0014-draft-purchase.md): what
// was bought, then the checkout itself, saved as one Purchase. The draft
// lives on the device, so this loads everything still To buy, whatever date
// window the queue was filtered to (kept only for the way back), and the
// view picks the draft's lines out of it.
export default async function RecordPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const user = await requireUser();
  if (user.role === "support_agent") redirect("/home");
  const backHref = `/purchase-queue${windowQuery(await searchParams)}`;

  const groups = await withCurrentOrganization(({ organizationId, tx }) =>
    loadPurchaseGroups(tx, organizationId, resolveDateWindow({})),
  );

  return <RecordPurchaseView groups={groups} draftKey={draftPurchaseKey(user)} backHref={backHref} today={todayInRoleTimezone(user.role)} />;
}
