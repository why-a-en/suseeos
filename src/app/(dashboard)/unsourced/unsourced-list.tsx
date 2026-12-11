"use client";

import type { ReactNode } from "react";
import { DataViews, ViewToggle, useListView, type Column } from "@/components/ui/data-views";
import { Thumb } from "@/components/ui/thumb";
import { Badge } from "@/components/ui/badge";
import { itemStatusLabel, type ItemStatus } from "@/lib/item-status";
import { UNSOURCED_REASON_LABEL, type UnsourcedReason } from "@/lib/unsourced";

// The tablet table and cards for Unsourced. Times arrive already formatted:
// a relative time computed again here would disagree with the server's HTML
// by the time it hydrates.

interface ItemRow {
  id: string;
  productName: string;
  quantity: number;
  selection: string;
  reason: UnsourcedReason | null;
}

/** "Need to follow up": one customer, and everything they can't get. */
export interface FollowUpRow {
  customerId: string;
  customerName: string;
  items: ItemRow[];
  waiting: string;
}

/** "Closed": one decided item. */
export interface ClosedItemRow extends ItemRow {
  imageUrl?: string;
  customerName: string;
  status: ItemStatus;
  note: string | null;
  outcome: string;
}

function ItemLines({ items }: { items: ItemRow[] }) {
  return items.map((i) => (
    <span key={i.id} className="block truncate">
      {i.productName}
      {i.selection ? `, ${i.selection}` : ""} ×{i.quantity}
      {i.reason ? <span className="text-text-faint"> · {UNSOURCED_REASON_LABEL[i.reason]}</span> : null}
    </span>
  ));
}

function Reason({ reason }: { reason: UnsourcedReason }) {
  return (
    <span className="inline-block self-start rounded-xs border border-surface-invert px-1.5 font-ui text-small-strong text-text-strong">
      {UNSOURCED_REASON_LABEL[reason]}
    </span>
  );
}

const FOLLOW_UP_COLUMNS: Column<FollowUpRow>[] = [
  {
    key: "customer",
    header: "Customer",
    cell: (r) => <span className="font-ui text-body-strong text-text-strong">{r.customerName}</span>,
  },
  {
    key: "items",
    header: "Can't get",
    className: "w-2/3 max-w-0",
    cell: (r) => (
      <span className="block py-3">
        <ItemLines items={r.items} />
      </span>
    ),
  },
  { key: "waiting", header: "Waiting", cell: (r) => <span className="text-text-muted">{r.waiting}</span> },
];

const CLOSED_COLUMNS: Column<ClosedItemRow>[] = [
  {
    key: "product",
    header: "Item",
    className: "w-1/3 max-w-0",
    cell: (i) => (
      <span className="flex items-center gap-3">
        <Thumb src={i.imageUrl} size={36} label="product" />
        <span className="min-w-0">
          <span className="block truncate font-ui text-body-strong text-text-strong">
            {i.productName} <span className="font-normal text-text-faint">×{i.quantity}</span>
          </span>
          {i.selection ? <span className="block truncate font-ui text-small text-text-faint">{i.selection}</span> : null}
        </span>
      </span>
    ),
  },
  { key: "customer", header: "Customer", cell: (i) => i.customerName },
  { key: "reason", header: "Reason", cell: (i) => (i.reason ? <Reason reason={i.reason} /> : "—") },
  {
    key: "note",
    header: "Note",
    className: "hidden w-1/4 max-w-0 lg:table-cell",
    cell: (i) => <span className="block truncate text-text-muted">{i.note ? `“${i.note}”` : "—"}</span>,
  },
  { key: "outcome", header: "Outcome", cell: (i) => <span className="text-text-muted">{i.outcome}</span> },
  { key: "status", header: "Status", cell: (i) => <Badge status={itemStatusLabel(i.status)} /> },
];

function FollowUpCard({ row }: { row: FollowUpRow }) {
  return (
    <>
      <span className="truncate font-ui text-body-strong text-text-strong">{row.customerName}</span>
      <span className="font-ui text-small text-text-body">
        <ItemLines items={row.items} />
      </span>
      <span className="mt-auto border-t border-line-hairline pt-2.5 font-ui text-small text-text-muted">{row.waiting}</span>
    </>
  );
}

function ClosedCard({ item }: { item: ClosedItemRow }) {
  return (
    <>
      <span className="flex items-start gap-3">
        <Thumb src={item.imageUrl} size={48} label="product" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-ui text-body-strong text-text-strong">
            {item.productName} <span className="font-normal text-text-faint">×{item.quantity}</span>
          </span>
          <span className="block truncate font-ui text-small text-text-faint">
            {item.customerName}
            {item.selection ? ` · ${item.selection}` : ""}
          </span>
        </span>
        <Badge status={itemStatusLabel(item.status)} />
      </span>
      {item.reason ? <Reason reason={item.reason} /> : null}
      {item.note ? <span className="line-clamp-2 font-ui text-small text-text-body">“{item.note}”</span> : null}
      <span className="mt-auto border-t border-line-hairline pt-2.5 font-ui text-small text-text-muted">{item.outcome}</span>
    </>
  );
}

/** `phone` is the page's own rows. */
export function FollowUpList({ rows, phone, empty }: { rows: FollowUpRow[]; phone: ReactNode; empty: ReactNode }) {
  const [view] = useListView("unsourced");
  return (
    <DataViews
      rows={rows}
      rowKey={(r) => r.customerId}
      rowHref={(r) => `/unsourced/customer/${r.customerId}`}
      rowLabel={(r) => r.customerName}
      columns={FOLLOW_UP_COLUMNS}
      card={(r) => <FollowUpCard row={r} />}
      view={view}
      noun="customers"
      empty={empty}
      phone={phone}
    />
  );
}

/** `phone` is the page's own rows. */
export function ClosedList({ rows, phone, empty }: { rows: ClosedItemRow[]; phone: ReactNode; empty: ReactNode }) {
  const [view] = useListView("unsourced");
  return (
    <DataViews
      rows={rows}
      rowKey={(i) => i.id}
      rowHref={(i) => `/unsourced/${i.id}`}
      rowLabel={(i) => `${i.productName} for ${i.customerName}`}
      columns={CLOSED_COLUMNS}
      card={(i) => <ClosedCard item={i} />}
      view={view}
      noun="items"
      empty={empty}
      phone={phone}
    />
  );
}

/** The Table/Cards switch for the page's TopBar — the same remembered
 *  choice both lists read. */
export function UnsourcedViewToggle() {
  const [view, setView] = useListView("unsourced");
  return <ViewToggle value={view} onChange={setView} />;
}
