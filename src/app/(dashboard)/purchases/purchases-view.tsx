"use client";

import { useState } from "react";
import { Screen, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SearchField } from "@/components/ui/search-field";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { Stat, StatStrip } from "@/components/ui/stat-strip";
import { SectionHeader } from "@/components/ui/section-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Row } from "@/components/ui/row";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/icon";
import { dateWindowSentence, parseISODay, type DateWindow } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import { DataViews, ViewToggle, useListView, type Column } from "@/components/ui/data-views";
import type { PurchaseSummary } from "./query";
import { formatTHB, platformLabel, purchaseTitle } from "./format";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

function dayLabel(isoDay: string): string {
  const d = parseISODay(isoDay);
  return d ? DAY.format(d) : isoDay;
}

function InvoiceMark({ p }: { p: PurchaseSummary }) {
  return p.photoCount > 0 ? <span className="text-text-muted">{p.photoCount} photo{p.photoCount === 1 ? "" : "s"}</span> : <Badge tone="accent">No invoice</Badge>;
}

// Tablet table and cards (DataViews). The day becomes a column instead of
// a section header, so a page of rows can cross days.
const COLUMNS: Column<PurchaseSummary>[] = [
  { key: "day", header: "Date", cell: (p) => <span className="text-text-muted">{dayLabel(p.purchasedOn)}</span> },
  {
    key: "title",
    header: "Purchase",
    cell: (p) => <span className="font-ui text-body-strong text-text-strong">{purchaseTitle(p)}</span>,
  },
  {
    key: "items",
    header: "Items",
    className: "w-1/3 max-w-0",
    cell: (p) => (
      <span className="block truncate text-text-muted">
        {p.units} {p.units === 1 ? "unit" : "units"} · {p.products.join(", ") || "no items"}
      </span>
    ),
  },
  { key: "buyer", header: "Buyer", className: "hidden lg:table-cell", cell: (p) => p.buyerName ?? "—" },
  { key: "invoice", header: "Invoice", cell: (p) => <InvoiceMark p={p} /> },
  {
    key: "total",
    header: "Total",
    className: "text-right",
    cell: (p) => <span className="font-ui text-body-strong text-text-strong [font-variant-numeric:tabular-nums]">{formatTHB(p.totalAmount)}</span>,
  },
];

function PurchaseCard({ p }: { p: PurchaseSummary }) {
  return (
    <>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-label tracking-label text-text-faint uppercase">{dayLabel(p.purchasedOn)}</span>
        <InvoiceMark p={p} />
      </span>
      <span className="truncate font-ui text-body-strong text-text-strong">{purchaseTitle(p)}</span>
      <span className="line-clamp-2 font-ui text-small text-text-faint">
        {p.units} {p.units === 1 ? "unit" : "units"} · {p.products.join(", ") || "no items"}
      </span>
      <span className="flex items-center justify-between gap-2 border-t border-line-hairline pt-2.5 font-ui text-small">
        <span className="truncate text-text-faint">{p.buyerName ?? "—"}</span>
        <span className="shrink-0 font-ui text-body-strong text-text-strong [font-variant-numeric:tabular-nums]">{formatTHB(p.totalAmount)}</span>
      </span>
    </>
  );
}

/** Purchases, newest first, grouped by the day of the checkout. Each row
 *  leads with its invoice state — a missing invoice is the one thing on
 *  this screen that wants doing — then order number and total. */
export function PurchasesView({ purchases, window: dateWindow }: { purchases: PurchaseSummary[]; window: DateWindow }) {
  const [q, setQ] = useState("");
  const [view, setView] = useListView("purchases");
  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? purchases.filter((p) =>
        [platformLabel(p.platform) ?? "", p.platformOrderRef ?? "", p.buyerName ?? "", ...p.products].some((s) =>
          s.toLowerCase().includes(needle),
        ),
      )
    : purchases;

  const spent = filtered.reduce((n, p) => n + Number(p.totalAmount), 0);
  const missingInvoice = filtered.filter((p) => p.photoCount === 0).length;
  const rangeLabel = dateWindowSentence(dateWindow);

  const emptyState = (
    <EmptyState
      icon="receipt-text"
      title={q ? "No match." : "No purchases yet."}
      body={
        q
          ? `Nothing matches that${rangeLabel ? " " + rangeLabel : ""}.`
          : `Purchases recorded from To purchase show up here${rangeLabel ? ", filtered " + rangeLabel : ""}.`
      }
    />
  );

  // Totals and search: inside the scrolling list on a phone, pinned above
  // the paged table on a tablet.
  const summary = (
    <>
      <StatStrip className="mt-4 mb-1">
        <Stat value={compact.format(spent)} label="spent · THB" />
        <Stat value={filtered.length} label={filtered.length === 1 ? "purchase" : "purchases"} />
      </StatStrip>
      <Toolbar>
        <SearchField
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onClear={() => setQ("")}
          placeholder="Search order no., product"
          trailing={<DateRangeFilter window={dateWindow} />}
        />
      </Toolbar>
    </>
  );

  const days: { day: string; rows: PurchaseSummary[] }[] = [];
  for (const p of filtered) {
    const last = days.at(-1);
    if (last?.day === p.purchasedOn) last.rows.push(p);
    else days.push({ day: p.purchasedOn, rows: [p] });
  }

  return (
    <Screen wide>
      <TopBar
        backHref="/home"
        title="Purchases"
        eyebrow={missingInvoice ? `${missingInvoice} without invoice` : "checkouts"}
        right={<ViewToggle value={view} onChange={setView} />}
      />
      {/* Tablet: the totals and search stay put above the paged table. On a
          phone they scroll away with the list, as before. */}
      <div className="hidden md:block">
        {summary}
      </div>
      <DataViews
        rows={filtered}
        rowKey={(p) => p.id}
        rowHref={(p) => `/purchases/${p.id}`}
        rowLabel={(p) => purchaseTitle(p)}
        columns={COLUMNS}
        card={(p) => <PurchaseCard p={p} />}
        view={view}
        noun="purchases"
        resetKey={q}
        empty={emptyState}
        phone={
          <>
            {summary}
            {filtered.length === 0 ? (
              emptyState
            ) : (
              days.map(({ day, rows }) => (
                <section key={day}>
                  <SectionHeader right={formatTHB(rows.reduce((n, p) => n + Number(p.totalAmount), 0))}>{dayLabel(day)}</SectionHeader>
                  {rows.map((p) => (
                    <Row key={p.id} href={`/purchases/${p.id}`} className="min-h-[62px]">
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-sm border",
                          p.photoCount > 0 ? "border-line-hairline text-text-muted" : "border-line-strong text-text-strong",
                        )}
                        aria-hidden
                      >
                        <Icon name={p.photoCount > 0 ? "receipt-text" : "image-off"} size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-ui text-body-strong text-text-strong">
                          {purchaseTitle(p)}
                        </span>
                        <span className="mt-0.5 block truncate font-ui text-small text-text-faint">
                          {p.units} {p.units === 1 ? "unit" : "units"} · {p.products.join(", ") || "no items"}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className="font-ui text-small-strong text-text-strong [font-variant-numeric:tabular-nums]">
                          {formatTHB(p.totalAmount)}
                        </span>
                        {p.photoCount > 0 ? (
                          <span className="font-mono text-label tracking-label uppercase text-text-faint">{p.buyerName ?? "—"}</span>
                        ) : (
                          <Badge tone="accent">No invoice</Badge>
                        )}
                      </span>
                      <Icon name="chevron-right" size={16} color="var(--color-text-faint)" />
                    </Row>
                  ))}
                </section>
              ))
            )}
          </>
        }
      />

    </Screen>
  );
}
