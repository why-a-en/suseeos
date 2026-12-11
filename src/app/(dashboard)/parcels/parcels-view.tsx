"use client";

import { itemStatusLabel } from "@/lib/item-status";
import { useTransition } from "react";
import { debounce, useQueryState } from "nuqs";
import { Screen, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { OrderItemRow } from "@/components/ui/order-item-row";
import { SectionHeader } from "@/components/ui/section-header";
import { EmptyState } from "@/components/ui/empty-state";
import { dateWindowSentence, type DateWindow } from "@/lib/date-range";
import { Badge } from "@/components/ui/badge";
import { DataViews, ViewToggle, useListView, type Column } from "@/components/ui/data-views";

export type ParcelStage = "purchased" | "received" | "packed";
/** Packed stage only: whether the item's whole Order can go out (ADR-0009). */
export type ReadyFilter = "all" | "ready" | "waiting";

export interface ParcelItem {
  id: string;
  orderId: string;
  quantity: number;
  status: ParcelStage;
  productName: string;
  customerName: string;
  selection: string[];
  /** Packed items only (null otherwise): can the whole Order be sent? */
  ready: boolean | null;
  /** Packed items only: "Order ready · 2 of 2 packed", "Waiting on …". */
  hint: string | null;
}

const SEGMENTS: { value: ParcelStage | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "purchased", label: "Purchased" },
  { value: "received", label: "Received" },
  { value: "packed", label: "Packed" },
];

const HEADING: Record<ParcelStage | "all", string> = {
  all: "All stages",
  purchased: "Out for purchase",
  received: "Arrived, to pack",
  packed: "Packed, to send",
};

const READY_HEADING: Record<Exclude<ReadyFilter, "all">, string> = {
  ready: "Ready to send",
  waiting: "Waiting on the rest",
};

const READY_EMPTY: Record<Exclude<ReadyFilter, "all">, string> = {
  ready: "No order is fully packed yet",
  waiting: "No packed item is waiting on the rest of its order",
};

const STAGE_EMPTY: Record<ParcelStage | "all", string> = {
  all: "No items in any stage",
  purchased: "Nothing out for purchase",
  received: "Nothing has arrived waiting to be packed",
  packed: "Nothing packed waiting to be sent",
};


// Tablet table and cards (DataViews).
const COLUMNS: Column<ParcelItem>[] = [
  {
    key: "product",
    header: "Item",
    className: "w-1/3 max-w-0",
    cell: (i) => (
      <span className="block truncate font-ui text-body-strong text-text-strong">
        {i.productName} <span className="font-normal text-text-faint">×{i.quantity}</span>
      </span>
    ),
  },
  {
    key: "selection",
    header: "Options",
    className: "max-w-0",
    cell: (i) => <span className="block truncate text-text-muted">{i.selection.join(" · ") || "—"}</span>,
  },
  { key: "customer", header: "Customer", cell: (i) => i.customerName },
  {
    key: "hint",
    header: "Order",
    className: "hidden max-w-0 lg:table-cell",
    cell: (i) => <span className="block truncate text-text-muted">{i.hint ?? "—"}</span>,
  },
  { key: "status", header: "Stage", cell: (i) => <Badge status={itemStatusLabel(i.status)} /> },
];

function ParcelCard({ item }: { item: ParcelItem }) {
  return (
    <>
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 truncate font-ui text-body-strong text-text-strong">
          {item.productName} <span className="font-normal text-text-faint">×{item.quantity}</span>
        </span>
        <Badge status={itemStatusLabel(item.status)} />
      </span>
      <span className="truncate font-ui text-small text-text-faint">{item.selection.join(" · ") || "No options"}</span>
      <span className="mt-auto flex flex-col gap-0.5 border-t border-line-hairline pt-2.5 font-ui text-small">
        <span className="truncate text-text-body">{item.customerName}</span>
        {item.hint ? <span className="truncate text-text-muted">{item.hint}</span> : null}
      </span>
    </>
  );
}

/** The parcel queue. Tapping a row opens /parcels/<id> rather than a Sheet
 *  over the list — an order row opens a page, so a parcel row does too, and
 *  the advance/cancel actions live there with it.
 *
 *  The toolbar is the Order log's on purpose — customer search with the date
 *  trigger beside it, stage segments under — so staff who use both screens
 *  learn one set of controls. All three filters are server filters
 *  (`shallow: false`): the URL is the query, see (list)/page.tsx. */
export function ParcelsView({
  items,
  status: initialStatus,
  window: dateWindow,
  ready: initialReady,
  readyCounts,
}: {
  items: ParcelItem[];
  status: ParcelStage | "all";
  window: DateWindow;
  ready: ReadyFilter;
  readyCounts: { ready: number; waiting: number };
}) {
  // One transition for every filter, so the list fades while any of them is
  // waiting on the server — otherwise the previous result sits there looking
  // like a confident answer to the new question.
  const [isFiltering, startFiltering] = useTransition();
  const [status, setStatus] = useQueryState<ParcelStage | "all">("status", {
    defaultValue: "all",
    parse: (v): ParcelStage | "all" => (["purchased", "received", "packed"].includes(v) ? (v as ParcelStage) : "all"),
    serialize: (v) => (v === "all" ? "" : v),
    shallow: false,
    startTransition: startFiltering,
  });
  // Debounced: each keystroke is a server round-trip, so the URL is only
  // written once typing pauses. The input itself stays responsive.
  const [q, setQ] = useQueryState("q", {
    defaultValue: "",
    shallow: false,
    limitUrlUpdates: debounce(350),
    startTransition: startFiltering,
  });
  // Only shown under Packed; cleared whenever the stage changes, so a stale
  // ?ready= never narrows a stage it doesn't apply to.
  const [ready, setReady] = useQueryState<ReadyFilter>("ready", {
    defaultValue: "all",
    parse: (v): ReadyFilter => (v === "ready" || v === "waiting" ? v : "all"),
    serialize: (v) => (v === "all" ? "" : v),
    shallow: false,
    startTransition: startFiltering,
  });
  const [view, setView] = useListView("parcels");
  const active = status ?? initialStatus;
  const activeReady = active === "packed" ? (ready ?? initialReady) : "all";

  const rangeLabel = dateWindowSentence(dateWindow);
  const narrowed = q.trim() !== "" || rangeLabel !== "";
  const emptyBody = `${q.trim() ? `No parcels for that customer` : activeReady !== "all" ? READY_EMPTY[activeReady] : STAGE_EMPTY[active]}${
    q.trim() && active !== "all" ? ` in ${SEGMENTS.find((s) => s.value === active)?.label}` : ""
  }${rangeLabel ? ` ordered ${rangeLabel}` : ""}.`;

  const emptyState = <EmptyState icon="box" title={narrowed ? "No match." : "Nothing here."} body={emptyBody} />;

  return (
    <Screen wide>
      <TopBar backHref="/home" title="Parcels" eyebrow="customer service" right={<ViewToggle value={view} onChange={setView} />} />
      <Toolbar className="pb-2">
        <SearchField
          value={q}
          onChange={(e) => setQ(e.target.value || null)}
          onClear={() => setQ(null)}
          placeholder="Customer name or phone"
          trailing={<DateRangeFilter window={dateWindow} />}
        />
      </Toolbar>
      <Toolbar className="pt-0">
        <SegmentedControl
          options={SEGMENTS}
          value={active}
          onChange={(v) => {
            void setReady(null);
            void setStatus(v === "all" ? null : v);
          }}
        />
        {active === "packed" ? (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={activeReady}
            // Re-pressing the active chip emits "" — swallow it, a filter
            // always has exactly one selection (same as SegmentedControl).
            onValueChange={(next) => next && setReady(next === "all" ? null : (next as ReadyFilter))}
            className="mt-2 flex flex-wrap gap-2"
            aria-label="Order readiness"
          >
            <ToggleGroupItem value="all" className="rounded-full px-3.5">
              All
            </ToggleGroupItem>
            <ToggleGroupItem value="ready" className="rounded-full px-3.5">
              Ready to send {readyCounts.ready}
            </ToggleGroupItem>
            <ToggleGroupItem value="waiting" className="rounded-full px-3.5">
              Waiting {readyCounts.waiting}
            </ToggleGroupItem>
          </ToggleGroup>
        ) : null}
      </Toolbar>
      <DataViews
        className={
          isFiltering
            ? "opacity-55 transition-opacity duration-fast ease-standard"
            : "transition-opacity duration-fast ease-standard"
        }
        rows={items}
        rowKey={(i) => i.id}
        rowHref={(i) => `/parcels/${i.id}`}
        rowLabel={(i) => `${i.productName} for ${i.customerName}`}
        columns={COLUMNS}
        card={(i) => <ParcelCard item={i} />}
        view={view}
        noun="items"
        resetKey={`${active}|${activeReady}|${q}|${rangeLabel}`}
        empty={emptyState}
        phone={
          <>
            <SectionHeader right={`${items.length} ${items.length === 1 ? "item" : "items"}`}>
              {activeReady !== "all" ? READY_HEADING[activeReady] : HEADING[active]}
            </SectionHeader>
            {items.length
              ? items.map((item) => (
                  <OrderItemRow
                    key={item.id}
                    product={item.productName}
                    selection={item.selection}
                    qty={item.quantity}
                    status={itemStatusLabel(item.status)}
                    customer={item.customerName}
                    note={item.hint ?? undefined}
                    href={`/parcels/${item.id}`}
                  />
                ))
              : emptyState}
          </>
        }
      />
    </Screen>
  );
}
