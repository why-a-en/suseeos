import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { formatInRoleTimezone, todayInRoleTimezone } from "@/lib/timezone";
import { isUuid } from "@/lib/uuid";
import { loadPurchase } from "../query";
import { PurchaseDetailView } from "./purchase-detail-view";

// One checkout: its invoice, what was paid, and every Order Item it bought.
// Editable — mostly to attach the invoice once it turns up
// (docs/adr/0011-purchase-records.md).
export default async function PurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  if (user.role === "support_agent") redirect("/home");
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const purchase = await withCurrentOrganization(({ organizationId, tx }) => loadPurchase(tx, organizationId, id));
  if (!purchase) notFound();

  return (
    <PurchaseDetailView
      purchase={{ ...purchase, recordedLabel: formatInRoleTimezone(purchase.createdAt, user.role) }}
      today={todayInRoleTimezone(user.role)}
    />
  );
}
