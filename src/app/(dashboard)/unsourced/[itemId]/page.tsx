import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { formatInRoleTimezone } from "@/lib/timezone";
import { isUuid } from "@/lib/uuid";
import { loadUnsourcedItem } from "../query";
import { UnsourcedItemView } from "./unsourced-item-view";

// One item a Supplier couldn't buy: everything Support needs for the call
// to the customer, then the decision — send it back to buy, or cancel it
// (docs/adr/0013-unsourced-and-buy-sheet.md).
export default async function UnsourcedItemPage({ params }: { params: Promise<{ itemId: string }> }) {
  const user = await requireUser();
  const { itemId } = await params;
  if (!isUuid(itemId)) notFound();

  const found = await withCurrentOrganization(({ organizationId, tx }) => loadUnsourcedItem(tx, organizationId, itemId));
  if (!found) notFound();
  const { item, siblings } = found;

  return (
    <UnsourcedItemView
      item={item}
      siblings={siblings}
      canDecide={user.role !== "supplier"}
      handedOverLabel={item.unsourcedAt ? formatInRoleTimezone(item.unsourcedAt, user.role) : null}
    />
  );
}
