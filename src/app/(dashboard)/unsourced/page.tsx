import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { Screen, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { EmptyState } from "@/components/ui/empty-state";
import { Thumb } from "@/components/ui/thumb";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/icon";
import { itemStatusLabel } from "@/lib/item-status";
import { UNSOURCED_REASON_LABEL } from "@/lib/unsourced";
import { cn } from "@/lib/utils";
import { loadUnsourcedList, parseUnsourcedTab, type UnsourcedItem, type UnsourcedTab } from "./query";
import { timeAgo } from "./time-ago";
import { UnsourcedList, UnsourcedViewToggle, type UnsourcedListRow } from "./unsourced-list";

/**
 * Support's inbox for items a Supplier couldn't buy
 * (docs/adr/0013-unsourced-and-buy-sheet.md). "Needs decision" is the to-do
 * list, oldest first: each row already says the Supplier's reason and note,
 * so most calls to the customer can start from here. "Closed" is what was
 * decided — sent back to buy, or cancelled — including can't-source cancels
 * from before Unsourced existed.
 *
 * Every role can read it: Support decides, a Supplier sees what happened to
 * what they handed over, an Admin does either.
 */
export default async function UnsourcedPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireUser();
  const tab = parseUnsourcedTab((await searchParams).tab);
  const { items, openCount } = await withCurrentOrganization(({ organizationId, tx }) => loadUnsourcedList(tx, organizationId, tab));

  const rows: UnsourcedListRow[] = items.map((item) => ({
    id: item.id,
    productName: item.productName,
    imageUrl: item.imageUrl,
    quantity: item.quantity,
    selection: item.selection,
    customerName: item.customerName,
    status: item.status,
    reason: item.reason,
    note: item.note,
    when: tab === "open" ? (item.unsourcedAt ? timeAgo(item.unsourcedAt) : "—") : outcome(item),
  }));

  const empty = (
    <EmptyState
      icon="check-check"
      title={tab === "open" ? "Nothing to decide." : "Nothing closed yet."}
      body={
        tab === "open"
          ? "When a Supplier can't buy something, it comes here so Support can decide with the customer."
          : "Items you send back to buy or cancel are listed here."
      }
    />
  );

  return (
    <Screen wide>
      <TopBar
        backHref="/home"
        title="Unsourced"
        eyebrow={openCount ? `${openCount} need a decision` : "all decided"}
        right={<UnsourcedViewToggle />}
      />
      <Toolbar>
        <Tabs tab={tab} openCount={openCount} />
      </Toolbar>
      <UnsourcedList
        rows={rows}
        tab={tab}
        empty={empty}
        phone={
          items.length === 0 ? (
            empty
          ) : (
            <ul className="list-none pb-12">
              {items.map((item) => (
                <UnsourcedRow key={item.id} item={item} tab={tab} />
              ))}
            </ul>
          )
        }
      />
    </Screen>
  );
}

function Tabs({ tab, openCount }: { tab: UnsourcedTab; openCount: number }) {
  const options: { value: UnsourcedTab; label: string; href: string }[] = [
    { value: "open", label: openCount ? `Needs decision · ${openCount}` : "Needs decision", href: "/unsourced" },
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

function UnsourcedRow({ item, tab }: { item: UnsourcedItem; tab: UnsourcedTab }) {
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
            {tab === "open" && item.unsourcedAt ? ` · ${timeAgo(item.unsourcedAt)}` : ""}
          </span>
          {item.reason ? (
            <span className="mt-1.5 inline-block rounded-xs border border-surface-invert px-1.5 font-ui text-small-strong">
              {UNSOURCED_REASON_LABEL[item.reason]}
            </span>
          ) : null}
          {item.note ? <span className="mt-1 block font-ui text-small text-text-body">“{item.note}”</span> : null}
          {tab === "closed" ? <span className="mt-1 block font-ui text-small text-text-muted">{outcome(item)}</span> : null}
        </span>
        {tab === "closed" ? <Badge status={itemStatusLabel(item.status)} /> : <Icon name="chevron-right" size={16} color="var(--color-text-faint)" />}
      </Link>
    </li>
  );
}
