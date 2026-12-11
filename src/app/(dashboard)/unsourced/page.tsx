import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { Screen, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { EmptyState } from "@/components/ui/empty-state";
import { Thumb } from "@/components/ui/thumb";
import { Badge } from "@/components/ui/badge";
import { itemStatusLabel } from "@/lib/item-status";
import { groupByCustomer } from "@/lib/group-by-customer";
import { initials } from "@/lib/initials";
import { UNSOURCED_REASON_LABEL } from "@/lib/unsourced";
import { cn } from "@/lib/utils";
import { loadUnsourcedList, parseUnsourcedTab, type UnsourcedItem, type UnsourcedTab } from "./query";
import { timeAgo } from "./time-ago";
import { ClosedList, FollowUpList, UnsourcedViewToggle } from "./unsourced-list";

/**
 * Support's list of customers to follow up with, about items a Supplier
 * couldn't buy (docs/adr/0013-unsourced-and-buy-sheet.md). One row per
 * customer, longest waiting first, so it's one call however many items.
 * "Closed" is what was decided, item by item: sent back to buy, or
 * cancelled, including can't-source cancels from before Unsourced existed.
 *
 * Every role can read it: Support and Admins decide, a Supplier sees what
 * happened to what they handed over.
 */
export default async function UnsourcedPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser();
  const tab = parseUnsourcedTab((await searchParams).tab);
  const { items, customerCount } = await withCurrentOrganization(({ organizationId, tx }) => loadUnsourcedList(tx, organizationId, tab));

  const groups = tab === "open" ? groupByCustomer(items) : [];

  const empty = (
    <EmptyState
      icon="check-check"
      title={tab === "open" ? "No one to follow up." : "Nothing closed yet."}
      body={
        tab === "open"
          ? "When a Supplier can't buy something, the customer shows up here for Support to call."
          : "Items you send back to buy or cancel are listed here."
      }
    />
  );

  return (
    <Screen wide>
      <TopBar
        backHref="/home"
        title="Unsourced"
        eyebrow={customerCount ? `${customerCount} ${customerCount === 1 ? "customer" : "customers"} waiting` : "all followed up"}
        right={<UnsourcedViewToggle />}
      />
      <Toolbar>
        <Tabs tab={tab} openLabel={user.role === "supplier" ? "With Support" : "Need to follow up"} count={customerCount} />
      </Toolbar>
      {tab === "open" ? (
        <FollowUpList
          rows={groups.map((g) => ({
            customerId: g.customerId,
            customerName: g.items[0].customerName,
            items: g.items,
            waiting: g.items[0].unsourcedAt ? timeAgo(g.items[0].unsourcedAt) : "—",
          }))}
          empty={empty}
          phone={
            groups.length === 0 ? (
              empty
            ) : (
              <ul className="list-none pb-12">
                {groups.map((g) => (
                  <CustomerRow key={g.customerId} customerId={g.customerId} items={g.items} />
                ))}
              </ul>
            )
          }
        />
      ) : (
        <ClosedList
          rows={items.map((item) => ({ ...item, outcome: outcome(item) }))}
          empty={empty}
          phone={
            items.length === 0 ? (
              empty
            ) : (
              <ul className="list-none pb-12">
                {items.map((item) => (
                  <ClosedRow key={item.id} item={item} />
                ))}
              </ul>
            )
          }
        />
      )}
    </Screen>
  );
}

function Tabs({ tab, openLabel, count }: { tab: UnsourcedTab; openLabel: string; count: number }) {
  const options: { value: UnsourcedTab; label: string; href: string }[] = [
    { value: "open", label: count ? `${openLabel} · ${count}` : openLabel, href: "/unsourced" },
    { value: "closed", label: "Closed", href: "/unsourced?tab=closed" },
  ];
  return (
    <nav aria-label="Unsourced" className="grid w-full grid-cols-2 overflow-hidden rounded-sm border border-line-strong">
      {options.map((o) => (
        <Link
          key={o.value}
          href={o.href}
          replace
          aria-current={o.value === tab ? "page" : undefined}
          className={cn(
            "flex h-10 items-center justify-center font-ui text-small-strong no-underline outline-none",
            "transition-[scale,background-color] duration-fast ease-standard focus-visible:shadow-[var(--focus-ring)] active:scale-[0.985]",
            o.value === tab ? "bg-accent text-accent-ink" : "text-text-strong active:bg-surface-hover",
          )}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

function outcome(item: UnsourcedItem): string {
  if (item.status === "cancelled") return item.cancelledAt ? `Cancelled ${timeAgo(item.cancelledAt)}` : "Cancelled";
  if (item.retriedAt) return `Sent back to buy ${timeAgo(item.retriedAt)}`;
  return "Decided";
}

function CustomerRow({ customerId, items }: { customerId: string; items: UnsourcedItem[] }) {
  const { customerName, unsourcedAt } = items[0];
  return (
    <li className="border-t border-line-hairline first:border-t-0">
      <Link
        href={`/unsourced/customer/${customerId}`}
        className="flex items-start gap-3 px-5 py-3 text-text-strong no-underline outline-none transition-colors duration-fast ease-standard active:bg-surface-hover focus-visible:shadow-[var(--focus-ring)]"
      >
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent-wash font-mono text-label tracking-[0.04em] text-accent-text"
        >
          {initials(customerName)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="truncate font-ui text-body-strong">{customerName}</span>
            {unsourcedAt ? <span className="shrink-0 font-ui text-small text-text-faint">{timeAgo(unsourcedAt)}</span> : null}
          </span>
          {items.map((item) => (
            <span key={item.id} className="mt-1 block">
              <span className="block truncate font-ui text-small text-text-body">
                {item.productName}
                {item.selection ? `, ${item.selection}` : ""} ×{item.quantity}
              </span>
              {item.reason ? <span className="block font-ui text-small text-text-faint">{UNSOURCED_REASON_LABEL[item.reason]}</span> : null}
            </span>
          ))}
        </span>
      </Link>
    </li>
  );
}

function ClosedRow({ item }: { item: UnsourcedItem }) {
  return (
    <li className="border-t border-line-hairline first:border-t-0">
      <Link
        href={`/unsourced/${item.id}`}
        className="flex items-start gap-3 px-5 py-3 text-text-strong no-underline outline-none transition-colors duration-fast ease-standard active:bg-surface-hover focus-visible:shadow-[var(--focus-ring)]"
      >
        <Thumb src={item.imageUrl} size={48} label="product" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-ui text-body-strong">
            {item.productName} <span className="font-normal text-text-faint">×{item.quantity}</span>
          </span>
          <span className="mt-0.5 block truncate font-ui text-small text-text-faint">
            {item.customerName}
            {item.selection ? ` · ${item.selection}` : ""}
          </span>
          {item.reason ? (
            <span className="mt-1.5 inline-block rounded-xs border border-surface-invert px-1.5 font-ui text-small-strong">
              {UNSOURCED_REASON_LABEL[item.reason]}
            </span>
          ) : null}
          {item.note ? <span className="mt-1 block font-ui text-small text-text-body">“{item.note}”</span> : null}
          <span className="mt-1 block font-ui text-small text-text-muted">{outcome(item)}</span>
        </span>
        <Badge status={itemStatusLabel(item.status)} />
      </Link>
    </li>
  );
}
