import Link from "next/link";
import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { requireUser, roleLabel, type AppRole } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { agentEncouragement, agentProgress, BEST_DAY_WINDOW, type AgentProgress } from "@/lib/agent-progress";
import { startOfDay } from "@/lib/date-range";
import { todayInRoleTimezone } from "@/lib/timezone";
import { UNSOURCED_REASON_LABEL, type UnsourcedReason } from "@/lib/unsourced";
import { orders, orderItems, customers, products } from "@/db/schema";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { StatDial } from "@/components/ui/stat-dial";
import { SectionHeader } from "@/components/ui/section-header";
import { Badge } from "@/components/ui/badge";
import { Icon, type IconName } from "@/components/icon";
import { getStoreSetup, isSetupDismissed, type StoreSetup } from "@/lib/store-setup";
import { cn } from "@/lib/utils";
import { SetupChecklist } from "./setup-checklist";

interface MenuItem {
  href: string;
  label: string;
  icon: IconName;
}

// Not "shortcuts": for nearly all of these, Home is the only way in. A
// role's own tab-bar destinations stay out (see (dashboard)/layout.tsx's
// NAV_BY_ROLE) — repeating a tab here is the same place twice, one tap
// further away.
//
// One order for every role: the life of an order first (ordered, bought,
// couldn't be bought, packed), then the records people look up, then what's
// rarely opened.
//
// Admin's set is the union of the other two: the role is a superset, so an
// admin who also logs orders needs one account, not two.
const MENU_BY_ROLE: Record<AppRole, MenuItem[]> = {
  admin: [
    { href: "/orders", label: "Orders", icon: "receipt" },
    { href: "/purchase-queue", label: "To Purchase", icon: "shopping-cart" },
    { href: "/purchases", label: "Purchases", icon: "receipt-text" },
    { href: "/unsourced", label: "Unsourced", icon: "triangle-alert" },
    { href: "/parcels", label: "Parcels", icon: "box" },
    { href: "/products", label: "Products", icon: "package" },
    { href: "/customers", label: "Customers", icon: "users" },
    { href: "/admin/staff", label: "Staff", icon: "user-plus" },
  ],
  support_agent: [
    { href: "/parcels", label: "Parcels", icon: "box" },
    { href: "/products", label: "Products", icon: "package" },
    { href: "/customers", label: "Customers", icon: "users" },
    { href: "/unsourced", label: "Unsourced", icon: "triangle-alert" },
  ],
  supplier: [
    { href: "/purchases", label: "Purchases", icon: "receipt-text" },
    { href: "/unsourced", label: "Unsourced", icon: "triangle-alert" },
    { href: "/products", label: "Products", icon: "package" },
    { href: "/customers", label: "Customers", icon: "users" },
  ],
};

// The tab bar only has room for each role's two highest-frequency tasks
// (see (dashboard)/layout.tsx) — small phones can't take 5 tap targets in
// one bar. Home is the hub everything else hangs off, reached via the
// raised center tab: for supplier it's the only remaining path to
// Settings/sign-out, not just a nice-to-have shortcuts page.
function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

interface HomeData {
  /** Admin and Supplier: the week's Products, and how many are dealt with. */
  buying: { toPurchase: number; bought: number; total: number } | null;
  /** Orders placed over the last 7 days (Admin) or today (Supplier). */
  orderCount: number;
  /** Support Agent only: their own Orders. */
  progress: AgentProgress | null;
  draftTotal: number;
  draftPreview: { id: string; customerName: string; itemCount: number }[];
  purchaseTotal: number;
  purchasePreview: { productId: string; productName: string; totalQuantity: number; orderCount: number }[];
  /** Support and Admin: Unsourced items to talk to the customer about,
   *  oldest first (docs/adr/0013-unsourced-and-buy-sheet.md). */
  followUpTotal: number;
  followUps: { id: string; productName: string; quantity: number; customerName: string; reason: UnsourcedReason | null }[];
  /** Admin only, and only while the card is still wanted — null hides it. */
  setup: StoreSetup | null;
}

export default async function HomePage() {
  const user = await requireUser();
  const menu = MENU_BY_ROLE[user.role];
  const isAdmin = user.role === "admin";
  // Each role's own work list. Admin's Home is an overview, so it has
  // neither: drafts are under Orders > Draft, and what's to buy is in the
  // Purchase Queue.
  const seesDrafts = user.role === "support_agent";
  const seesPurchaseQueue = user.role === "supplier";
  // Support and Admins follow up on Unsourced items with the customer; a
  // Supplier already handed them over, so their Home doesn't ask
  // (docs/adr/0013-unsourced-and-buy-sheet.md).
  const followsUp = user.role !== "supplier";
  const seesBuying = user.role !== "support_agent";

  // "Today" (and the greeting below) is server-local time — there's no
  // per-org timezone on the schema yet (see db/schema.ts's orders table), so
  // this matches wherever the app is deployed rather than the store's actual
  // timezone. Good enough for a single-org app; worth a real org.timezone
  // column if that changes. The Support Agent's own progress is the
  // exception: "your best day" has to mean their day, so it uses the role's.
  const now = new Date();
  const startOfToday = startOfDay(now);
  // "This week" is the last 7 days, the same window Insights opens on.
  const weekStart = startOfDay(now);
  weekStart.setDate(weekStart.getDate() - 6);

  // Preview cap for the bottom-of-page list — the full count still comes
  // through untouched (draftTotal / purchaseTotal), this only bounds how
  // many rows render before "See all".
  const PREVIEW_CAP = 5;
  // Fewer here: this list sits above the menu, so it can't push it away.
  const FOLLOW_UP_CAP = 3;

  const wantsSetup = isAdmin && !(await isSetupDismissed(user.organizationId));

  const { buying, orderCount, progress, draftTotal, draftPreview, purchaseTotal, purchasePreview, followUpTotal, followUps, setup } =
    await withCurrentOrganization(async (ctx): Promise<HomeData> => {
      const { organizationId, tx } = ctx;
      const storeSetup = wantsSetup ? await getStoreSetup(ctx) : null;
      const data: HomeData = {
        buying: null,
        orderCount: 0,
        progress: null,
        draftTotal: 0,
        draftPreview: [],
        purchaseTotal: 0,
        purchasePreview: [],
        followUpTotal: 0,
        followUps: [],
        setup: storeSetup && !(storeSetup.hasStaff && storeSetup.hasProducts) ? storeSetup : null,
      };

      if (seesBuying) {
        const [{ placed }] = await tx
          .select({ placed: sql<number>`count(*)::int` })
          .from(orders)
          .where(and(eq(orders.organizationId, organizationId), gte(orders.placedAt, isAdmin ? weekStart : startOfToday)));
        data.orderCount = placed;

        // What was ordered this week, by when the *item* was added, as the
        // Purchase Queue's own date filter does. A Product counts as bought
        // once none of its items are left to buy. Unsourced and Cancelled
        // items are neither bought nor waiting to be.
        const weekItems = await tx
          .select({ productId: orderItems.productId, status: orderItems.status })
          .from(orderItems)
          .where(
            and(
              eq(orderItems.organizationId, organizationId),
              gte(orderItems.createdAt, weekStart),
              inArray(orderItems.status, ["to_buy", "purchased", "received", "packed", "sent"]),
            ),
          );
        const all = new Set(weekItems.map((r) => r.productId));
        const waiting = new Set(weekItems.filter((r) => r.status === "to_buy").map((r) => r.productId));
        data.buying = { toPurchase: waiting.size, bought: all.size - waiting.size, total: all.size };
      }

      if (followsUp) {
        const unsourced = and(eq(orderItems.organizationId, organizationId), eq(orderItems.status, "unsourced"));
        data.followUps = await tx
          .select({
            id: orderItems.id,
            productName: products.name,
            quantity: orderItems.quantity,
            customerName: customers.name,
            reason: orderItems.unsourcedReason,
          })
          .from(orderItems)
          .innerJoin(products, eq(products.id, orderItems.productId))
          .innerJoin(orders, eq(orders.id, orderItems.orderId))
          .innerJoin(customers, eq(customers.id, orders.customerId))
          .where(unsourced)
          .orderBy(asc(orderItems.unsourcedAt), asc(orderItems.id))
          .limit(FOLLOW_UP_CAP);
        const [{ open }] = await tx.select({ open: sql<number>`count(*)::int` }).from(orderItems).where(unsourced);
        data.followUpTotal = open;
      }

      // Pending Order Items grouped by product — the Supplier's to-do list.
      if (seesPurchaseQueue) {
        const pendingRows = await tx
          .select({ productId: orderItems.productId, productName: products.name, orderId: orderItems.orderId, quantity: orderItems.quantity })
          .from(orderItems)
          .innerJoin(products, eq(products.id, orderItems.productId))
          .where(and(eq(orderItems.organizationId, organizationId), eq(orderItems.status, "to_buy")));

        const byProduct = new Map<string, { productId: string; productName: string; totalQuantity: number; orderIds: Set<string> }>();
        for (const r of pendingRows) {
          let group = byProduct.get(r.productId);
          if (!group) {
            group = { productId: r.productId, productName: r.productName, totalQuantity: 0, orderIds: new Set() };
            byProduct.set(r.productId, group);
          }
          group.totalQuantity += r.quantity;
          group.orderIds.add(r.orderId);
        }
        data.purchaseTotal = byProduct.size;
        data.purchasePreview = Array.from(byProduct.values())
          .map((g) => ({ productId: g.productId, productName: g.productName, totalQuantity: g.totalQuantity, orderCount: g.orderIds.size }))
          .sort((a, b) => b.totalQuantity - a.totalQuantity)
          .slice(0, PREVIEW_CAP);
      }

      // Drafts aren't a "today" thing — one could sit unfinished for days —
      // and only Support ever creates or resumes one (Supplier never sees
      // the wizard that makes one, see (dashboard)/layout.tsx's canCreate
      // gate), so only they get the list below (and the count is 0, not
      // fetched, for anyone else).
      if (!seesDrafts) return data;

      // A day of slack: the window is counted in the agent's days, not the
      // server's, and agentProgress drops whatever falls outside it.
      const since = new Date(now.getTime() - (BEST_DAY_WINDOW + 1) * 86_400_000);
      const own = await tx
        .select({ placedAt: orders.placedAt })
        .from(orders)
        .where(and(eq(orders.organizationId, organizationId), eq(orders.createdBy, user.id), gte(orders.placedAt, since)));
      data.progress = agentProgress(
        own.flatMap((o) => (o.placedAt ? [o.placedAt] : [])),
        (date) => todayInRoleTimezone(user.role, date),
        now,
      );

      const draftRows = await tx
        .select({ id: orders.id, customerName: customers.name })
        .from(orders)
        .innerJoin(customers, eq(customers.id, orders.customerId))
        .where(and(eq(orders.organizationId, organizationId), isNull(orders.placedAt)))
        .orderBy(desc(orders.createdAt));

      const previewIds = draftRows.slice(0, PREVIEW_CAP).map((d) => d.id);
      const itemRows =
        previewIds.length === 0 ? [] : await tx.select({ orderId: orderItems.orderId }).from(orderItems).where(inArray(orderItems.orderId, previewIds));
      const itemCountById = new Map<string, number>();
      for (const r of itemRows) itemCountById.set(r.orderId, (itemCountById.get(r.orderId) ?? 0) + 1);

      data.draftTotal = draftRows.length;
      data.draftPreview = draftRows
        .slice(0, PREVIEW_CAP)
        .map((d) => ({ id: d.id, customerName: d.customerName, itemCount: itemCountById.get(d.id) ?? 0 }));
      return data;
    });

  const subline = progress
    ? agentEncouragement(progress)
    : followUpTotal > 0
      ? `${followUpTotal} ${followUpTotal === 1 ? "item" : "items"} to follow up.`
      : seesPurchaseQueue && buying && buying.toPurchase > 0
        ? `${buying.toPurchase} ${buying.toPurchase === 1 ? "product" : "products"} to buy.`
        : null;

  return (
    <Screen>
      <TopBar brand title="Home" eyebrow={roleLabel(user.role)} />
      <ScrollBody>
        <div className="px-5 pt-4">
          <div className="font-display text-display-sm tracking-display text-text-strong">
            {greeting(now.getHours())}, {user.name.split(" ")[0]}
          </div>
          {subline ? <p className="pt-1 font-ui text-small text-text-muted">{subline}</p> : null}
        </div>

        {setup ? <SetupChecklist setup={setup} /> : null}

        {buying ? (
          <StatDial
            value={buying.toPurchase}
            label="To purchase"
            done={buying.bought}
            total={buying.total}
            summary={`${buying.bought} of ${buying.total} products bought this week`}
            side={
              isAdmin
                ? [
                    { value: orderCount, label: "Orders", detail: "this week" },
                    { value: buying.bought, label: "Bought", detail: `of ${buying.total} products` },
                  ]
                : [
                    { value: buying.bought, label: "Bought", detail: `of ${buying.total} products` },
                    { value: orderCount, label: "Orders", detail: "today" },
                  ]
            }
          />
        ) : null}

        {/* An agent is only ever measured against themselves — no ranking
            against colleagues — and a slower week simply isn't compared. */}
        {progress ? (
          <StatDial
            value={progress.today}
            label="Your orders today"
            done={progress.today}
            total={Math.max(progress.bestBefore, 1)}
            summary={`Your best day is ${progress.bestBefore}`}
            side={[
              {
                value: progress.week,
                label: "This week",
                detail: progress.lastWeek > 0 && progress.week > progress.lastWeek ? `${progress.week - progress.lastWeek} more than last` : undefined,
              },
              { value: Math.max(progress.bestBefore, progress.today), label: "Best day", detail: `past ${BEST_DAY_WINDOW} days` },
            ]}
          />
        ) : null}

        {/* Same module as the Platform Home's "Needs attention": someone is
            waiting on these, so they go above the menu. */}
        {followUpTotal > 0 ? (
          <>
            <SectionHeader className="mt-3" right={followUpTotal}>
              Need to follow up
            </SectionHeader>
            <div className="mx-5 mb-3 overflow-hidden rounded-md border border-line-hairline bg-surface-card">
              {followUps.map((d, i) => (
                <Link
                  key={d.id}
                  href={`/unsourced/${d.id}`}
                  className={cn(
                    "ds-nav-link flex items-center gap-3 px-4 py-3 text-text-strong",
                    "transition-colors duration-fast ease-standard hover:bg-surface-hover active:bg-surface-hover",
                    (i < followUps.length - 1 || followUpTotal > followUps.length) && "border-b border-line-hairline",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-ui text-body-strong">
                      {d.productName} ×{d.quantity}
                    </div>
                    <div className="truncate font-ui text-small text-text-faint">
                      {d.customerName}
                      {d.reason ? ` · ${UNSOURCED_REASON_LABEL[d.reason]}` : ""}
                    </div>
                  </div>
                  <Badge status="Unsourced" />
                </Link>
              ))}
              {followUpTotal > followUps.length ? (
                <Link
                  href="/unsourced"
                  className="ds-nav-link block px-4 py-2.5 text-center font-ui text-small-strong text-accent-text transition-colors duration-fast ease-standard active:bg-surface-hover"
                >
                  See all {followUpTotal} items
                </Link>
              ) : null}
            </div>
          </>
        ) : null}

        <SectionHeader className={followUpTotal > 0 ? undefined : "mt-3"}>Menu</SectionHeader>
        <div className="grid grid-cols-2 gap-3 px-5 pb-6">
          {menu.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="ds-nav-link flex flex-col items-center justify-center gap-2.5 rounded-md border border-line-hairline bg-surface-card px-3 py-5 text-text-strong shadow-raised transition-transform duration-fast ease-standard active:scale-[0.985]"
            >
              <span className="relative flex size-10 items-center justify-center rounded-full bg-surface-raised">
                <Icon name={s.icon} size={20} />
                {s.href === "/unsourced" && followUpTotal > 0 ? (
                  <span className="absolute -top-1 -right-2 min-w-5 rounded-full bg-accent px-1.5 text-center font-ui text-[11px] leading-5 font-bold text-accent-ink [font-variant-numeric:tabular-nums]">
                    {followUpTotal}
                  </span>
                ) : null}
              </span>
              <span className="text-center font-ui text-small-strong">{s.label}</span>
            </Link>
          ))}
        </div>

        {/* A bordered panel holding compact rows — deliberately neither the
            flat full-bleed row list (Orders/Customers) nor the icon-tile
            grid above (Menu): drafts are neither a destination nor a
            record, they're unfinished work waiting on you, so this reads as
            its own module rather than blending into either existing
            pattern. */}
        {seesDrafts ? (
          <>
            <SectionHeader right={draftTotal > 0 ? `${draftTotal} waiting` : undefined}>Draft orders</SectionHeader>
            <div className="mx-5 mb-6 overflow-hidden rounded-md border border-line-hairline bg-surface-card">
              {draftPreview.length === 0 ? (
                <div className="px-4 py-5 text-center font-ui text-small text-text-faint">
                  No drafts waiting — orders you save partway through show up here.
                </div>
              ) : (
                draftPreview.map((d, i) => (
                  <Link
                    key={d.id}
                    href={`/orders/new?draft=${d.id}`}
                    className={
                      "ds-nav-link flex items-center gap-2.5 px-4 py-3 text-text-strong " +
                      (i < draftPreview.length - 1 || draftTotal > draftPreview.length ? "border-b border-line-hairline" : "")
                    }
                  >
                    <Icon name="clock" size={16} color="var(--color-text-faint)" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-ui text-body-strong">{d.customerName}</div>
                      <div className="font-ui text-small text-text-faint">
                        {d.itemCount} item{d.itemCount === 1 ? "" : "s"}
                      </div>
                    </div>
                    <Badge tone="quiet">Draft</Badge>
                  </Link>
                ))
              )}
              {draftTotal > draftPreview.length ? (
                <Link href="/orders" className="ds-nav-link block px-4 py-2.5 text-center font-ui text-small-strong text-accent-text">
                  See all {draftTotal} drafts
                </Link>
              ) : null}
            </div>
          </>
        ) : null}

        {/* Supplier's equivalent of the draft panel above — same module
            shape (a bordered panel of compact rows, not a destination grid
            or a flat full-bleed list), pending Order Items grouped by
            product instead of unfinished orders, since that's the thing
            actually waiting on a Supplier day to day. */}
        {seesPurchaseQueue ? (
          <>
            <SectionHeader right={purchaseTotal > 0 ? `${purchaseTotal} pending` : undefined}>To purchase</SectionHeader>
            <div className="mx-5 mb-6 overflow-hidden rounded-md border border-line-hairline bg-surface-card">
              {purchasePreview.length === 0 ? (
                <div className="px-4 py-5 text-center font-ui text-small text-text-faint">Nothing pending — new demand from Support shows up here.</div>
              ) : (
                purchasePreview.map((g, i) => (
                  <Link
                    key={g.productId}
                    href="/purchase-queue"
                    className={
                      "ds-nav-link flex items-center gap-2.5 px-4 py-3 text-text-strong " +
                      (i < purchasePreview.length - 1 || purchaseTotal > purchasePreview.length ? "border-b border-line-hairline" : "")
                    }
                  >
                    <Icon name="shopping-cart" size={16} color="var(--color-text-faint)" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-ui text-body-strong">{g.productName}</div>
                      <div className="font-ui text-small text-text-faint">
                        {g.totalQuantity} unit{g.totalQuantity === 1 ? "" : "s"} · {g.orderCount} order{g.orderCount === 1 ? "" : "s"}
                      </div>
                    </div>
                  </Link>
                ))
              )}
              {purchaseTotal > purchasePreview.length ? (
                <Link href="/purchase-queue" className="ds-nav-link block px-4 py-2.5 text-center font-ui text-small-strong text-accent-text">
                  See all {purchaseTotal} products
                </Link>
              ) : null}
            </div>
          </>
        ) : null}
      </ScrollBody>
    </Screen>
  );
}
