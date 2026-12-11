"use client";

import type { ReactNode } from "react";
import { DataViews, ViewToggle, useListView, type Column } from "@/components/ui/data-views";
import { Thumb } from "@/components/ui/thumb";
import { Badge } from "@/components/ui/badge";
import { itemStatusLabel, type ItemStatus } from "@/lib/item-status";
import { UNSOURCED_REASON_LABEL, type UnsourcedReason } from "@/lib/unsourced";
import type { UnsourcedTab } from "./query";

/** One Unsourced item for the tablet table/cards, with its times already
 *  formatted on the server (a relative time computed again here would
 *  disagree with the server's HTML by the time it hydrates). */
export interface UnsourcedListRow {
  id: string;
  productName: string;
  imageUrl?: string;
  quantity: number;
  selection: string;
  customerName: string;
  status: ItemStatus;
  reason: UnsourcedReason | null;
  note: string | null;
  /** "3h ago" (Needs decision) or "Cancelled 2d ago" (Closed). */
  when: string;
}

function columns(tab: UnsourcedTab): Column<UnsourcedListRow>[] {
  return [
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
    {
      key: "reason",
      header: "Reason",
      cell: (i) =>
        i.reason ? (
          <span className="inline-block rounded-xs border border-surface-invert px-1.5 font-ui text-small-strong text-text-strong">
            {UNSOURCED_REASON_LABEL[i.reason]}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "note",
      header: "Note",
      className: "hidden w-1/4 max-w-0 lg:table-cell",
      cell: (i) => <span className="block truncate text-text-muted">{i.note ? `“${i.note}”` : "—"}</span>,
    },
    { key: "when", header: tab === "open" ? "Waiting" : "Outcome", cell: (i) => <span className="text-text-muted">{i.when}</span> },
    ...(tab === "closed"
      ? [{ key: "status", header: "Status", cell: (i: UnsourcedListRow) => <Badge status={itemStatusLabel(i.status)} /> }]
      : []),
  ];
}

function UnsourcedCard({ item, tab }: { item: UnsourcedListRow; tab: UnsourcedTab }) {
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
        {tab === "closed" ? <Badge status={itemStatusLabel(item.status)} /> : null}
      </span>
      {item.reason ? (
        <span className="self-start rounded-xs border border-surface-invert px-1.5 font-ui text-small-strong text-text-strong">
          {UNSOURCED_REASON_LABEL[item.reason]}
        </span>
      ) : null}
      {item.note ? <span className="line-clamp-2 font-ui text-small text-text-body">“{item.note}”</span> : null}
      <span className="mt-auto border-t border-line-hairline pt-2.5 font-ui text-small text-text-muted">{item.when}</span>
    </>
  );
}

/** The Unsourced list's tablet table/cards; `phone` is the page's own rows. */
export function UnsourcedList({
  rows,
  tab,
  phone,
  empty,
}: {
  rows: UnsourcedListRow[];
  tab: UnsourcedTab;
  phone: ReactNode;
  empty: ReactNode;
}) {
  const [view] = useListView("unsourced");
  return (
    <DataViews
      rows={rows}
      rowKey={(i) => i.id}
      rowHref={(i) => `/unsourced/${i.id}`}
      rowLabel={(i) => `${i.productName} for ${i.customerName}`}
      columns={columns(tab)}
      card={(i) => <UnsourcedCard item={i} tab={tab} />}
      view={view}
      noun="items"
      resetKey={tab}
      empty={empty}
      phone={phone}
    />
  );
}

/** The Table/Cards switch for the page's TopBar — the same remembered
 *  choice UnsourcedList reads. */
export function UnsourcedViewToggle() {
  const [view, setView] = useListView("unsourced");
  return <ViewToggle value={view} onChange={setView} />;
}
