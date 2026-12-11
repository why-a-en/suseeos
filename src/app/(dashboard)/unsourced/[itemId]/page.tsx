import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { formatInRoleTimezone } from "@/lib/timezone";
import { isUuid } from "@/lib/uuid";
import { loadUnsourcedItem } from "../query";
import { UnsourcedItemView } from "./unsourced-item-view";

// One item a Supplier couldn't buy, once it's been decided: a record of what
// happened. While it's still open it belongs to its customer's page, where
// everything they can't get is decided together.
export default async function UnsourcedItemPage({ params }: { params: Promise<{ itemId: string }> }) {
  const user = await requireUser();
  const { itemId } = await params;
  if (!isUuid(itemId)) notFound();

  const found = await withCurrentOrganization(({ organizationId, tx }) => loadUnsourcedItem(tx, organizationId, itemId));
  if (!found) notFound();
  const { item, siblings } = found;
  if (item.status === "unsourced") redirect(`/unsourced/customer/${item.customerId}`);

  return (
    <UnsourcedItemView
      item={item}
      siblings={siblings}
      handedOverLabel={item.unsourcedAt ? formatInRoleTimezone(item.unsourcedAt, user.role) : null}
    />
  );
}
