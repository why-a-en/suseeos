import { requireUser, roleLabel } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { resolveDateWindow } from "@/lib/date-range";
import { draftPurchaseKey } from "@/lib/draft-purchase";
import { PurchaseQueueView } from "../purchase-queue-view";
import { loadPurchaseGroups, windowQuery } from "../query";

// The Supplier's dedicated home screen (docs/PRD.md §6.3) — the core
// feature: pending Order Items grouped by Product, across every order and
// customer, so today's demand is visible at a glance. Tapping a Product
// opens its buy sheet; what's bought is kept as a draft (../record), then
// recorded as one Purchase. Search is client-side over the
// already-fetched groups; pending-queue size for one shop doesn't warrant a
// server round-trip per keystroke.
export default async function PurchaseQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  // This is a supplier's own tab (see (dashboard)/layout.tsx's NAV_BY_ROLE)
  // but an admin's Home shortcut instead — same page, different place in the
  // hierarchy, so the TopBar has to differ: brand for the tab, a back arrow
  // for the shortcut (CLAUDE.md "Every nested screen has a back button").
  const user = await requireUser();
  const isTab = user.role === "supplier";

  const params = await searchParams;
  const dateWindow = resolveDateWindow(params);

  const { groups, all } = await withCurrentOrganization(async ({ organizationId, tx }) => {
    const groups = await loadPurchaseGroups(tx, organizationId, dateWindow);
    const filtered = dateWindow.from !== null || dateWindow.to !== null;
    return { groups, all: filtered ? await loadPurchaseGroups(tx, organizationId, resolveDateWindow({})) : groups };
  });

  return (
    <PurchaseQueueView
      groups={groups}
      allLines={all.flatMap((g) => g.breakdown)}
      draftKey={draftPurchaseKey(user)}
      window={dateWindow}
      isTab={isTab}
      roleLabel={roleLabel(user.role)}
      windowQuery={windowQuery(params)}
    />
  );
}
