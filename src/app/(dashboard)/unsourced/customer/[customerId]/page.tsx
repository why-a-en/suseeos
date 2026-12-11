import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { formatInRoleTimezone } from "@/lib/timezone";
import { isUuid } from "@/lib/uuid";
import { loadFollowUp } from "../../query";
import { timeAgo } from "../../time-ago";
import { FollowUpView } from "./follow-up-view";

// One customer and everything they can't get, for the call to them, then a
// decision on each item (docs/adr/0013-unsourced-and-buy-sheet.md).
export default async function FollowUpPage({ params }: { params: Promise<{ customerId: string }> }) {
  const user = await requireUser();
  const { customerId } = await params;
  if (!isUuid(customerId)) notFound();

  const { items, stillComing } = await withCurrentOrganization(({ organizationId, tx }) => loadFollowUp(tx, organizationId, customerId));
  // Nothing left to follow up: all decided, perhaps by someone else just now.
  if (items.length === 0) redirect("/unsourced");

  return (
    <FollowUpView
      customerName={items[0].customerName}
      customerPhone={items[0].customerPhone}
      waiting={items[0].unsourcedAt ? timeAgo(items[0].unsourcedAt) : null}
      items={items.map((item) => ({
        ...item,
        reported: item.unsourcedAt ? `${item.unsourcedBy ?? "A supplier"} · ${formatInRoleTimezone(item.unsourcedAt, user.role)}` : null,
      }))}
      stillComing={stillComing}
      canDecide={user.role !== "supplier"}
    />
  );
}
