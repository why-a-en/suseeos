"use client";

import { useState, useTransition } from "react";
import { debounce, useQueryState } from "nuqs";
import { Screen, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { EmptyState } from "@/components/ui/empty-state";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/icon";
import { dateWindowSentence, type DateWindow } from "@/lib/date-range";
import { ToastFromQuery } from "@/components/toast-from-query";
import { Badge } from "@/components/ui/badge";
import { ORDER_STATUS_LABEL, ORDER_STATUS_TONE, type OrderStatus } from "@/lib/order-status";
import { DataViews, ViewToggle, useListView, type Column } from "@/components/ui/data-views";
import { loadMoreOrdersAction } from "./actions";

const ORDER_STATUSES = ["pending", "completed", "cancelled", "draft"] as const satisfies readonly OrderStatus[];
import type { OrdersCursor, OrdersFilters } from "./query";

// An Order's status is derived from its items, never stored (see
// docs/adr/0010-order-status.md and src/lib/order-status.ts): Pending while
// anything is in progress, Completed once everything left went out,
// Cancelled when nothing did, Draft until placed. The filter runs in SQL
// (services/order-status.ts). Each row also carries its badge, and a Pending
// row says how far along it is ("1 of 3 sent").
const STATUS_SEGMENTS: { value: OrderStatus; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "draft", label: "Draft" },
];

// Pending is the default view — the orders someone still has to act on.
const DEFAULT_STATUS: OrderStatus = "pending";

const STATUS_EMPTY: Record<OrderStatus, string> = {
  pending: "No orders in progress",
  completed: "No completed orders",
  cancelled: "No cancelled orders",
  draft: "No draft orders",
};

// Tablet table and cards (DataViews). Same fields as the phone row.
const COLUMNS: Column<OrderRowData>[] = [
  {
    key: "number",
    header: "Order",
    className: "w-24",
    cell: (o) => <span className="font-mono text-label tracking-label text-text-muted">#{o.orderNumber}</span>,
  },
  {
    key: "customer",
    header: "Customer",
    cell: (o) => <span className="font-ui text-body-strong text-text-strong">{o.customerName}</span>,
  },
  { key: "by", header: "Logged by", className: "hidden lg:table-cell", cell: (o) => o.creatorName },
  {
    key: "progress",
    header: "Progress",
    cell: (o) => <span className="text-text-muted">{o.progress ?? "—"}</span>,
  },
  {
    key: "placed",
    header: "Placed",
    cell: (o) => <time className="[font-variant-numeric:tabular-nums]">{o.createdAtLabel}</time>,
  },
  {
    key: "status",
    header: "Status",
    cell: (o) => <Badge tone={ORDER_STATUS_TONE[o.status]}>{ORDER_STATUS_LABEL[o.status]}</Badge>,
  },
];

function OrderCard({ order }: { order: OrderRowData }) {
  return (
    <>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-label tracking-label text-text-faint uppercase">
          #{order.orderNumber} · {order.createdAtLabel}
        </span>
        <Badge tone={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Badge>
      </span>
      <span className="truncate font-display text-display-sm tracking-display text-text-strong">{order.customerName}</span>
      <span className="flex items-center justify-between gap-2 border-t border-line-hairline pt-2.5 font-ui text-small text-text-faint">
        <span className="truncate">By {order.creatorName}</span>
        {order.progress ? <span className="shrink-0 text-text-muted">{order.progress}</span> : null}
      </span>
    </>
  );
}

function orderHref(order: OrderRowData) {
  return order.isDraft ? `/orders/new?draft=${order.id}` : `/orders/${order.id}`;
}

export interface OrderRowData {
  id: string;
  /** Random, unique per Store (services/orders.ts) — what's actually said
   *  aloud or typed to look an order up, never the id above. */
  orderNumber: string;
  customerName: string;
  /** Preformatted on the server — see formatOrderDate in page.tsx. */
  createdAtLabel: string;
  /** The Support Agent who logged it (orders.created_by) — the list's
   *  subtitle now that item status isn't shown here. */
  creatorName: string;
  /** True when the order hasn't been placed yet (placed_at is null) —
   *  tapping the row resumes the wizard (/orders/new?draft=<id>) instead
   *  of opening the detail page. The wizard fetches the resume payload
   *  itself. */
  isDraft: boolean;
  /** Derived from the order's items (src/lib/order-status.ts). */
  status: OrderStatus;
  /** Pending orders only: "1 of 3 sent". */
  progress: string | null;
}

export function OrdersView({
  orders,
  nextCursor,
  filters,
  canCreate,
  isTab,
  window: dateWindow,
}: {
  /** The first page, rendered by the route. Later pages are appended below. */
  orders: OrderRowData[];
  nextCursor: OrdersCursor | null;
  /** Exactly what the server filtered by — forwarded verbatim to the
   *  "Load more" action so page 2 can't be filtered differently from page 1. */
  filters: OrdersFilters;
  canCreate: boolean;
  /** A tab-bar destination for this role (Support Agent) leads with the
   *  mark; everyone else reaches it from a Home shortcut and gets a back
   *  button instead. */
  isTab: boolean;
  window: DateWindow;
}) {
  // `shallow: false` on both, which is the change that made search correct.
  // These used to be client-only filters over whatever the fixed 50-row cap
  // had returned — a customer whose latest order fell outside that window was
  // simply unfindable, and the UI said "No match" rather than admitting it
  // had only looked at part of the table. Now the URL is the query, and both
  // filters run in SQL over every row.
  //
  // `debounce` is what makes that affordable: a keystroke is no longer a free
  // client-side array filter but a server round-trip, so the URL is only
  // written once typing pauses. nuqs keeps the input itself responsive in the
  // meantime — the local value updates immediately, only the navigation waits.
  const [isFiltering, startFiltering] = useTransition();
  const [q, setQ] = useQueryState("q", {
    defaultValue: "",
    shallow: false,
    limitUrlUpdates: debounce(350),
    startTransition: startFiltering,
  });
  const [status, setStatus] = useQueryState<OrderStatus>("status", {
    defaultValue: DEFAULT_STATUS,
    parse: (v): OrderStatus => ((ORDER_STATUSES as readonly string[]).includes(v) ? (v as OrderStatus) : DEFAULT_STATUS),
    serialize: (v) => (v === DEFAULT_STATUS ? "" : v),
    shallow: false,
    startTransition: startFiltering,
  });

  // Pages 2..n. The route re-renders page 1 whenever a filter changes, so
  // these have to be dropped at the same moment or the list would show the
  // new first page followed by the previous filter's tail. Comparing against
  // the filters the server actually used is more reliable than watching the
  // nuqs values, which update before the new page arrives.
  const filterKey = JSON.stringify(filters);
  const [appended, setAppended] = useState<OrderRowData[]>([]);
  const [cursor, setCursor] = useState<OrdersCursor | null>(nextCursor);
  const [seenKey, setSeenKey] = useState(filterKey);
  if (seenKey !== filterKey) {
    setSeenKey(filterKey);
    setAppended([]);
    setCursor(nextCursor);
  }

  const [isLoadingMore, startLoadingMore] = useTransition();

  function loadMore() {
    if (!cursor) return;
    startLoadingMore(async () => {
      const page = await loadMoreOrdersAction(filters, cursor);
      setAppended((prev) => [...prev, ...page.rows]);
      setCursor(page.nextCursor);
    });
  }

  const [view, setView] = useListView("orders");
  const rangeLabel = dateWindowSentence(dateWindow);
  const dateFiltered = dateWindow.custom || dateWindow.range !== "all";

  // No client-side filtering left — every row here already matched in SQL.
  const filtered = [...orders, ...appended];

  const emptyState = (
    <EmptyState
      icon="receipt"
      title={q || dateFiltered || status !== DEFAULT_STATUS ? "No match." : "Nothing in progress."}
      body={
        q
          ? `No ${ORDER_STATUS_LABEL[status].toLowerCase()} orders under that name${rangeLabel ? " " + rangeLabel : ""}.`
          : `${STATUS_EMPTY[status]}${rangeLabel ? " " + rangeLabel : ""}.`
      }
    />
  );

  return (
    <Screen wide>
      <ToastFromQuery param="placed" message="Order placed." />
      <ToastFromQuery param="draftDeleted" message="Draft deleted." />
      <TopBar
        brand={isTab}
        backHref={isTab ? undefined : "/home"}
        title="Orders"
        right={
          <>
            <ViewToggle value={view} onChange={setView} />
            {canCreate ? <IconButton icon="plus" label="New order" href="/orders/new" variant="solid" /> : null}
          </>
        }
      />
      {/* Search and the date trigger share one row — the date control stays
          narrow (icon-only until a window is picked) so search keeps the
          space it needs to be typed into on a phone. */}
      <Toolbar className="pb-2">
        <SearchField
          value={q}
          onChange={(e) => setQ(e.target.value || null)}
          onClear={() => setQ(null)}
          placeholder="Search by customer"
          trailing={<DateRangeFilter window={dateWindow} />}
        />
      </Toolbar>
      <Toolbar className="pt-0">
        <SegmentedControl options={STATUS_SEGMENTS} value={status} onChange={(v) => setStatus(v === DEFAULT_STATUS ? null : v)} />
      </Toolbar>
      {/* The list is the previous filter's result until the server answers.
          Fading it is what distinguishes "no matches" from "not asked yet" —
          without it, a slow query looks like a confident wrong answer, which
          is the exact failure this whole change set out to remove. */}
      <DataViews
        className={isFiltering ? "opacity-55 transition-opacity duration-fast ease-standard" : "transition-opacity duration-fast ease-standard"}
        rows={filtered}
        rowKey={(o) => o.id}
        rowHref={orderHref}
        rowLabel={(o) => `Order ${o.orderNumber}, ${o.customerName}`}
        columns={COLUMNS}
        card={(o) => <OrderCard order={o} />}
        view={view}
        noun="orders"
        hasMore={cursor !== null}
        loadingMore={isLoadingMore}
        onLoadMore={loadMore}
        resetKey={filterKey}
        empty={emptyState}
        phone={
          <>
            {filtered.length === 0 ? (
              emptyState
            ) : (
              filtered.map((order) => (
                <Row key={order.id} href={orderHref(order)} className="min-h-[62px]">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-ui text-body-strong text-text-strong">
                      <span className="text-text-faint">#{order.orderNumber}</span> {order.customerName}
                    </span>
                    <span className="mt-0.5 block truncate font-ui text-small text-text-faint">
                      By {order.creatorName}
                      {order.progress ? <span className="text-text-muted">{"  ·  " + order.progress}</span> : null}
                    </span>
                  </span>
                  {/* Status over date: the badge is the order's own derived
                      status (pill-shaped, so it never reads as an item's square
                      lifecycle chip); the date is when it was logged. */}
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Badge tone={ORDER_STATUS_TONE[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Badge>
                    <time className="font-mono text-label tracking-label uppercase text-text-faint [font-variant-numeric:tabular-nums]">
                      {order.createdAtLabel}
                    </time>
                  </span>
                  <Icon name="chevron-right" size={16} color="var(--color-text-faint)" />
                </Row>
              ))
            )}

            {/* Keyset paging, not page numbers. The log is reverse-chronological
                and new orders land at the top, so OFFSET would shift rows under
                the reader — place an order while someone is deep in the list and
                they'd see a row twice. A cursor is anchored to a row, so it can't
                drift. "Load more" also keeps the scroll position, which numbered
                pages lose and which matters more here than anywhere: this is a
                phone, and the rows are the full width of it. */}
            {cursor ? (
              <div className="px-5 py-4">
                <Button full variant="secondary" icon="chevron-down" disabled={isLoadingMore} onClick={loadMore}>
                  {isLoadingMore ? "Loading…" : "Load more"}
                </Button>
              </div>
            ) : filtered.length > 0 ? (
              <p className="px-5 pt-3 pb-6 text-center font-ui text-small text-text-faint">
                {filtered.length === 1 ? "That's the only order" : `That's all ${filtered.length}`}
                {rangeLabel ? ` ${rangeLabel}` : ""}.
              </p>
            ) : null}
          </>
        }
      />
    </Screen>
  );
}
