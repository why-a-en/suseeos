import Link from "next/link";
import { requirePlatformUser } from "@/lib/auth";
import { listStores, platformMetrics, type StoreSummary } from "@/services/platform";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { StatTile } from "@/components/ui/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Row } from "@/components/ui/row";
import { Icon, type IconName } from "@/components/icon";
import { cn } from "@/lib/utils";
import {
  InviteBadge,
  StoreMonogram,
  SuspendedBadge,
  formatShortDate,
  inviteExpiry,
  plural,
} from "./_components/store-bits";

// The operator home. Built like the tenant Home on purpose — greeting, stat
// tiles, a shortcut grid, then modules — so the two surfaces feel like one
// product. Its one job beyond the numbers is "Needs attention": the Stores an
// operator would otherwise only find by scrolling the list. Theme and
// sign-out are in the TopBar's avatar menu.

function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

type Attention = { store: StoreSummary; detail: string; badge: "suspended" | "invite" | "expired" };

/** What an operator should act on, most urgent first: a suspended Store
 *  (its members are locked out), then a Store whose first Admin hasn't
 *  accepted, then one whose invitation lapsed with nobody in it at all. */
function needsAttention(stores: StoreSummary[], now: Date): Attention[] {
  const suspended = stores
    .filter((s) => s.status === "suspended")
    .map((store): Attention => ({ store, detail: "Members can't sign in", badge: "suspended" }));
  const waiting = stores
    .flatMap((store) =>
      store.status === "active" && store.memberCount === 0 && store.nextInviteExpiresAt
        ? [{ store, expiresAt: store.nextInviteExpiresAt }]
        : [],
    )
    .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
    .map(
      ({ store, expiresAt }): Attention => ({
        store,
        detail: `Admin hasn't accepted · ${inviteExpiry(expiresAt, now)}`,
        badge: "invite",
      }),
    );
  const lapsed = stores
    .filter((s) => s.status === "active" && s.memberCount === 0 && !s.nextInviteExpiresAt)
    .map((store): Attention => ({ store, detail: "No members and the invite lapsed — resend it", badge: "expired" }));
  return [...suspended, ...waiting, ...lapsed];
}

const SHORTCUTS: { href: string; label: string; icon: IconName; primary?: boolean }[] = [
  { href: "/platform/stores", label: "Stores", icon: "store" },
  { href: "/platform/users", label: "Users", icon: "users" },
  { href: "/platform/stores?new=1", label: "New Store", icon: "plus", primary: true },
];

const NEWEST_CAP = 3;

export default async function PlatformHome() {
  const user = await requirePlatformUser();
  const [m, stores] = await Promise.all([platformMetrics(), listStores()]);

  // Server-local time, same caveat as the tenant Home's greeting.
  const now = new Date();
  const attention = needsAttention(stores, now);
  const newest = stores.slice(0, NEWEST_CAP);

  return (
    <Screen>
      <TopBar brand title="Platform" eyebrow="Operator console" />
      <ScrollBody>
        <div className="px-5 pt-4">
          <div className="font-display text-display-sm tracking-display text-text-strong">
            {greeting(now.getHours())}, {user.name.split(" ")[0]}
          </div>
          <p className="pt-1 font-ui text-small text-text-muted">
            {attention.length === 0
              ? "Nothing needs you right now."
              : `${plural(attention.length, "Store")} ${attention.length === 1 ? "needs" : "need"} you.`}
          </p>
        </div>

        <div className="flex gap-3 px-5 pt-4">
          <StatTile
            value={m.stores.total}
            label={m.newLast7Days.stores > 0 ? `Stores · +${m.newLast7Days.stores} this wk` : "Stores"}
          />
          <StatTile
            value={m.users}
            label={m.newLast7Days.users > 0 ? `Users · +${m.newLast7Days.users} this wk` : "Users"}
          />
        </div>
        <div className="flex flex-wrap gap-1.5 px-5 pt-2.5">
          <Badge size="md">{plural(m.members.byRole.admin, "Admin")}</Badge>
          <Badge size="md">{m.members.byRole.support_agent} Support</Badge>
          <Badge size="md">{plural(m.members.byRole.supplier, "Supplier")}</Badge>
        </div>

        {attention.length > 0 && (
          <>
            <SectionHeader right={`${attention.length}`}>Needs attention</SectionHeader>
            <div className="mx-5 overflow-hidden rounded-md border border-line-hairline bg-surface-card">
              {attention.map(({ store, detail, badge }, i) => (
                <Link
                  key={store.id}
                  href={`/platform/stores/${store.id}`}
                  className={cn(
                    "ds-nav-link flex items-center gap-3 px-4 py-3 text-text-strong",
                    "transition-colors duration-fast ease-standard hover:bg-surface-hover active:bg-surface-hover",
                    i < attention.length - 1 && "border-b border-line-hairline",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-ui text-body-strong">{store.name}</div>
                    <div className="truncate font-ui text-small text-text-faint">{detail}</div>
                  </div>
                  {badge === "suspended" ? (
                    <SuspendedBadge />
                  ) : (
                    <InviteBadge label={badge === "invite" ? "Invite" : "Lapsed"} />
                  )}
                </Link>
              ))}
            </div>
          </>
        )}

        <SectionHeader>Manage</SectionHeader>
        <div className="grid grid-cols-3 gap-3 px-5">
          {SHORTCUTS.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className="ds-nav-link flex flex-col items-center justify-center gap-2.5 rounded-md border border-line-hairline bg-surface-card px-2 py-5 text-text-strong shadow-raised transition-transform duration-fast ease-standard active:scale-[0.985]"
            >
              <span
                className={cn(
                  "flex size-10 items-center justify-center rounded-full",
                  s.primary ? "bg-accent text-accent-ink" : "bg-surface-raised",
                )}
              >
                <Icon name={s.icon} size={20} />
              </span>
              <span className="text-center font-ui text-small-strong">{s.label}</span>
            </Link>
          ))}
        </div>

        {newest.length > 0 && (
          <>
            <SectionHeader
              className="mt-3"
              right={
                <Link href="/platform/stores" className="ds-nav-link text-text-body">
                  See all
                </Link>
              }
            >
              Newest Stores
            </SectionHeader>
            <div className="border-t border-line-hairline pb-8">
              {newest.map((store) => (
                <Row key={store.id} href={`/platform/stores/${store.id}`}>
                  <StoreMonogram name={store.name} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{store.name}</span>
                    <span className="truncate font-ui text-small text-text-faint">
                      {plural(store.memberCount, "member")} · {formatShortDate(store.createdAt)}
                    </span>
                  </div>
                  <Icon name="chevron-right" size={16} className="shrink-0 text-text-faint" />
                </Row>
              ))}
            </div>
          </>
        )}
      </ScrollBody>
    </Screen>
  );
}
