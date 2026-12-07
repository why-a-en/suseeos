"use client";

import { useState } from "react";
import { Screen, ScrollBody, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SearchField } from "@/components/ui/search-field";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { StatTile } from "@/components/ui/stat-tile";
import { SectionHeader } from "@/components/ui/section-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Row } from "@/components/ui/row";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/icon";
import { dateWindowSentence, parseISODay, type DateWindow } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import type { PurchaseSummary } from "./query";
import { formatMMK, platformLabel } from "./format";

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

function dayLabel(isoDay: string): string {
  const d = parseISODay(isoDay);
  return d ? DAY.format(d) : isoDay;
}

/** Purchases, newest first, grouped by the day of the checkout. Each row
 *  leads with its invoice state — a missing invoice is the one thing on
 *  this screen that wants doing — then platform, order number and total. */
export function PurchasesView({ purchases, window: dateWindow }: { purchases: PurchaseSummary[]; window: DateWindow }) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? purchases.filter((p) =>
        [platformLabel(p.platform), p.platformOrderRef ?? "", p.buyerName ?? "", ...p.products].some((s) =>
          s.toLowerCase().includes(needle),
        ),
      )
    : purchases;

  const spent = filtered.reduce((n, p) => n + Number(p.totalAmount), 0);
  const missingInvoice = filtered.filter((p) => p.photoCount === 0).length;
  const rangeLabel = dateWindowSentence(dateWindow);

  const days: { day: string; rows: PurchaseSummary[] }[] = [];
  for (const p of filtered) {
    const last = days.at(-1);
    if (last?.day === p.purchasedOn) last.rows.push(p);
    else days.push({ day: p.purchasedOn, rows: [p] });
  }

  return (
    <Screen>
      <TopBar backHref="/home" title="Purchases" eyebrow={missingInvoice ? `${missingInvoice} without invoice` : "checkouts"} />
      <ScrollBody>
        <div className="grid grid-cols-2 gap-2 px-5 pt-2 pb-3">
          <StatTile value={compact.format(spent)} label="spent · MMK" />
          <StatTile value={filtered.length} label={filtered.length === 1 ? "purchase" : "purchases"} />
        </div>
        <Toolbar>
          <SearchField
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onClear={() => setQ("")}
            placeholder="Search order no., product"
            trailing={<DateRangeFilter window={dateWindow} />}
          />
        </Toolbar>
        {filtered.length === 0 ? (
          <EmptyState
            icon="receipt-text"
            title={q ? "No match." : "No purchases yet."}
            body={
              q
                ? `Nothing matches that${rangeLabel ? " " + rangeLabel : ""}.`
                : `Purchases recorded from To purchase show up here${rangeLabel ? ", filtered " + rangeLabel : ""}.`
            }
          />
        ) : (
          days.map(({ day, rows }) => (
            <section key={day}>
              <SectionHeader right={formatMMK(rows.reduce((n, p) => n + Number(p.totalAmount), 0))}>{dayLabel(day)}</SectionHeader>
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
                      {platformLabel(p.platform)}
                      {p.platformOrderRef ? <span className="font-normal text-text-faint"> #{p.platformOrderRef}</span> : null}
                    </span>
                    <span className="mt-0.5 block truncate font-ui text-small text-text-faint">
                      {p.units} {p.units === 1 ? "unit" : "units"} · {p.products.join(", ") || "no items"}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span className="font-ui text-small-strong text-text-strong [font-variant-numeric:tabular-nums]">
                      {formatMMK(p.totalAmount)}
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
      </ScrollBody>
    </Screen>
  );
}
