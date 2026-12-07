"use client";

import { useState, type MouseEventHandler } from "react";
import { Figure } from "@/components/ui/figure";
import { Thumb } from "@/components/ui/thumb";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

interface BreakdownLine {
  orderItemId: string;
  customer: string;
  selection?: string;
  qty: number;
  /** The pending remainder of a line already bought in part. */
  short?: boolean;
}

/** The product this system exists for: one Product's whole pending demand,
 *  aggregated across every Order and Customer. "Add to purchase" doesn't
 *  mark anything — it picks this Product into the checkout being put
 *  together on the queue screen (one real checkout usually spans several
 *  Products), and the record step that follows is where the Supplier says
 *  how many they actually bought, what the checkout cost, and attaches the
 *  invoice (docs/adr/0009-partial-purchase-and-order-level-send.md,
 *  docs/adr/0011-purchase-records.md). */
export function PurchaseGroupCard({
  product,
  image,
  sourceUrl,
  totalQty,
  orderCount,
  breakdown = [],
  onOpenSource,
  selected = false,
  onToggleSelected,
  expanded: initial = false,
  className,
}: {
  product: string;
  image?: string | null;
  sourceUrl?: string | null;
  totalQty: number;
  orderCount: number;
  breakdown?: BreakdownLine[];
  onOpenSource?: MouseEventHandler<HTMLButtonElement>;
  /** Picked into the Purchase being put together on the queue screen. */
  selected?: boolean;
  onToggleSelected?: () => void;
  expanded?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(initial);
  const shortCount = breakdown.filter((b) => b.short).length;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-md border bg-surface-card shadow-raised transition-colors duration-fast ease-standard",
        selected ? "border-surface-invert" : "border-line-hairline",
        className,
      )}
    >
      <div className="flex gap-3 p-3.5">
        <Thumb src={image} size={64} label="product" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-ui text-title text-text-strong">{product}</div>
          <button
            type="button"
            onClick={onOpenSource}
            disabled={!sourceUrl}
            className={cn(
              "mt-1 inline-flex items-center gap-1.5 border-none bg-transparent p-0 font-ui text-small-strong underline-offset-[3px] decoration-1 outline-none transition-transform duration-instant ease-standard focus-visible:shadow-[var(--focus-ring)] enabled:active:scale-95",
              // Hueless accent: an accent link is only distinguishable from body
              // ink by its underline, so the underline is not optional.
              sourceUrl ? "cursor-pointer text-accent-text underline" : "cursor-default text-text-faint no-underline",
            )}
          >
            <Icon name={sourceUrl ? "external-link" : "link-2-off"} size={13} />
            {sourceUrl ? "Open listing" : "No listing URL"}
          </button>
        </div>
        <div className="text-right">
          <div className="font-ui text-metric-lg tracking-metric text-text-strong [font-variant-numeric:tabular-nums]">
            <Figure value={totalQty} />
          </div>
          <div className="mt-1 font-mono text-label tracking-label uppercase text-text-faint">to buy</div>
        </div>
      </div>

      {/* Radix Collapsible owns the open/closed wiring — aria-expanded,
          aria-controls and the id pairing between trigger and panel, which
          the hand-rolled version only had half of.
          `border-t` alone: pairing it with `border-none` (as this did) sets
          border-style:none and the divider silently never draws. */}
      <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger
        className="flex w-full cursor-pointer items-center justify-between border-t border-line-hairline bg-surface-sunken px-3.5 py-2 font-ui text-small text-text-muted outline-none transition-colors duration-fast ease-standard hover:text-text-body active:bg-surface-hover focus-visible:shadow-[var(--focus-ring)]"
      >
        <span>
          {orderCount} {orderCount === 1 ? "order" : "orders"}
          {shortCount > 0 ? ` · ${shortCount} short` : ""}
        </span>
        <Icon name={open ? "chevron-up" : "chevron-down"} size={15} />
      </CollapsibleTrigger>

      <CollapsibleContent>
        <div className="bg-surface-sunken px-3.5 pt-0.5 pb-2.5">
          {breakdown.map((b, i) => (
            <div key={b.orderItemId} className={cn("flex items-center gap-2 py-1.5", i > 0 && "border-t border-line-hairline")}>
              <span className="min-w-0 flex-1 truncate font-ui text-small text-text-body">{b.customer}</span>
              {b.short ? (
                <span className="rounded-xs border border-line-strong px-1.5 font-mono text-label tracking-label uppercase text-text-muted">
                  short
                </span>
              ) : null}
              {b.selection ? <span className="font-mono text-code text-text-muted">{b.selection}</span> : null}
              <span className="min-w-[26px] text-right font-ui text-small-strong text-text-strong [font-variant-numeric:tabular-nums]">×{b.qty}</span>
            </div>
          ))}
        </div>
      </CollapsibleContent>
      </Collapsible>

      <div className="border-t border-line-hairline p-3">
        <Button
          full
          variant={selected ? "primary" : "secondary"}
          icon={selected ? "check" : "plus"}
          aria-pressed={selected}
          onClick={onToggleSelected}
        >
          {selected ? "In this purchase" : "Add to purchase"}
        </Button>
      </div>
    </div>
  );
}
