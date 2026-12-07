"use client";

import { useState } from "react";
import { Screen, ScrollBody, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SearchField } from "@/components/ui/search-field";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { StatTile } from "@/components/ui/stat-tile";
import { PurchaseGroupCard } from "@/components/ui/purchase-group-card";
import { EmptyState } from "@/components/ui/empty-state";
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
  /** The current date window as a query string, carried into the confirm
   *  step so it allocates across exactly the lines this card showed. */
  windowQuery: string;
  /** The viewer's role, for the eyebrow, as on Home. Admins reach this
   *  screen too, so it can't be hardcoded to "supplier". */
  roleLabel: string;
}) {
  const [q, setQ] = useState("");
  const rangeLabel = dateWindowSentence(dateWindow);
  const dateFiltered = dateWindow.custom || dateWindow.range !== "all";
  const filtered = groups.filter((g) => g.productName.toLowerCase().includes(q.toLowerCase()));
  const totalUnits = groups.reduce((n, g) => n + g.totalQuantity, 0);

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
                purchaseHref={`/purchase-queue/${g.productId}${windowQuery}`}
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
    </Screen>
  );
}
