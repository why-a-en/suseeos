"use client";

import { useState } from "react";
import Link from "next/link";
import { Screen, ScrollBody, Toolbar, Foot } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SearchField } from "@/components/ui/search-field";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { StatTile } from "@/components/ui/stat-tile";
import { PurchaseGroupCard } from "@/components/ui/purchase-group-card";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/icon";
import { dateWindowSentence, type DateWindow } from "@/lib/date-range";
import type { PurchaseGroup } from "./query";

export function PurchaseQueueView({
  groups,
  window: dateWindow,
  isTab,
  windowQuery,
  roleLabel,
}: {
  groups: PurchaseGroup[];
  window: DateWindow;
  /** True for the Supplier, whose own tab this is; false for an Admin, who
   *  reaches it as a Home shortcut instead and needs a way back. */
  isTab: boolean;
  /** The current date window as a query string, carried into the record
   *  step so it allocates across exactly the lines these cards showed. */
  windowQuery: string;
  /** The viewer's role, for the eyebrow, as on Home. Admins reach this
   *  screen too, so it can't be hardcoded to "supplier". */
  roleLabel: string;
}) {
  const [q, setQ] = useState("");
  // The Products picked into the checkout being put together — one real
  // Lazada/TikTok checkout usually spans several (docs/adr/0011). Ids that
  // fall out of the queue (bought from another device) are simply ignored.
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const rangeLabel = dateWindowSentence(dateWindow);
  const dateFiltered = dateWindow.custom || dateWindow.range !== "all";
  const filtered = groups.filter((g) => g.productName.toLowerCase().includes(q.toLowerCase()));
  const totalUnits = groups.reduce((n, g) => n + g.totalQuantity, 0);

  const pickedGroups = groups.filter((g) => picked.has(g.productId));
  const pickedUnits = pickedGroups.reduce((n, g) => n + g.totalQuantity, 0);

  function toggle(productId: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  const recordQuery = new URLSearchParams(windowQuery.replace(/^\?/, ""));
  recordQuery.set("p", pickedGroups.map((g) => g.productId).join(","));
  const recordHref = `/purchase-queue/record?${recordQuery.toString()}`;

  return (
    <Screen>
      {isTab ? (
        <TopBar brand title="To purchase" eyebrow={roleLabel} />
      ) : (
        <TopBar backHref="/home" title="To purchase" eyebrow={roleLabel} />
      )}
      <ScrollBody>
        <div className="grid grid-cols-2 gap-2 px-5 pt-2 pb-3">
          <StatTile value={totalUnits} label="units to buy" />
          <StatTile value={groups.length} label="products" />
        </div>
        {/* Same one-row pairing as the Orders log — now the same call, not
            the same layout retyped. */}
        <Toolbar>
          <SearchField
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onClear={() => setQ("")}
            placeholder="Search products"
            trailing={<DateRangeFilter window={dateWindow} />}
          />
        </Toolbar>
        {filtered.length ? (
          <div className="grid gap-3 px-5 pb-12">
            {filtered.map((g) => (
              <PurchaseGroupCard
                key={g.productId}
                product={g.productName}
                image={g.imageUrl}
                sourceUrl={g.sourceUrl}
                totalQty={g.totalQuantity}
                orderCount={g.orderCount}
                breakdown={g.breakdown}
                selected={picked.has(g.productId)}
                onToggleSelected={() => toggle(g.productId)}
                onOpenSource={g.sourceUrl ? () => window.open(g.sourceUrl!, "_blank", "noreferrer") : undefined}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            icon="check-check"
            title={q || dateFiltered ? "No match." : "Queue's clear."}
            body={
              q
                ? `Nothing pending under that name${rangeLabel ? " " + rangeLabel : ""}.`
                : rangeLabel
                  ? `Nothing was ordered ${rangeLabel}.`
                  : "Nothing pending today."
            }
          />
        )}
      </ScrollBody>
      {pickedGroups.length > 0 ? (
        <Foot padded>
          <div className="mb-2 flex items-center justify-between font-ui text-small text-text-muted">
            <span>
              <span className="text-text-strong [font-variant-numeric:tabular-nums]">{pickedUnits}</span> units ·{" "}
              {pickedGroups.length} {pickedGroups.length === 1 ? "product" : "products"}
            </span>
            <button
              type="button"
              onClick={() => setPicked(new Set())}
              className="cursor-pointer border-none bg-transparent p-0 font-ui text-small-strong text-accent-text underline underline-offset-[3px] outline-none focus-visible:shadow-[var(--focus-ring)] transition-transform duration-instant ease-standard active:scale-95"
            >
              Clear
            </button>
          </div>
          <Button asChild full>
            <Link href={recordHref}>
              <Icon name="receipt-text" size={17} />
              Record purchase
            </Link>
          </Button>
        </Foot>
      ) : null}
    </Screen>
  );
}
