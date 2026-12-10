import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { resolveDateWindow } from "@/lib/date-range";
import { purchaseCartKey } from "@/lib/purchase-cart";
import { todayInRoleTimezone } from "@/lib/timezone";
import { loadPurchaseGroups, windowQuery } from "../query";
import { CartView } from "./cart-view";

// The cart behind the Purchase Queue (docs/adr/0014-purchase-cart.md): what
// was bought, then the checkout itself, saved as one Purchase. The cart
// lives on the device, so this loads everything still To buy, whatever date
// window the queue was filtered to (kept only for the way back), and the
// view picks the cart's lines out of it.
export default async function CartPage({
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

  return <CartView groups={groups} cartKey={purchaseCartKey(user)} backHref={backHref} today={todayInRoleTimezone(user.role)} />;
}
