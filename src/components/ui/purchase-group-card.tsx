"use client";

import { useState } from "react";
import { sourceLinkLabel } from "@/lib/source-links";
import Link from "next/link";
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
 *  aggregated across every Order and Customer. "Mark purchased" doesn't
 *  mark anything — it opens the confirm step (`purchaseHref`), where the
 *  Supplier says how many they actually bought and what happens to the
 *  rest. Marking straight from here could only ever claim whole lines, which
 *  was wrong whenever a listing ran short
 *  (docs/adr/0009-partial-purchase-and-order-level-send.md). */
export function PurchaseGroupCard({
  product,
  image,
  sourceLinks = [],
  totalQty,
  orderCount,
  breakdown = [],
  purchaseHref,
  expanded: initial = false,
  className,
}: {
  product: string;
  image?: string | null;
  /** Every listing it can be bought from — each opens in a new tab, labelled
   *  by shop and note so two sellers on the same shop read differently. */
  sourceLinks?: { url: string; note?: string | null }[];
  totalQty: number;
  orderCount: number;
  breakdown?: BreakdownLine[];
  /** The confirm step for this product. */
  purchaseHref: string;
  expanded?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(initial);
  const shortCount = breakdown.filter((b) => b.short).length;

  return (
    <div className={cn("overflow-hidden rounded-md border border-line-hairline bg-surface-card shadow-raised", className)}>
      <div className="flex gap-3 p-3.5">
        <Thumb src={image} size={64} label="product" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-ui text-title text-text-strong">{product}</div>
          {sourceLinks.length ? (
            <ul className="mt-1 grid list-none gap-0.5 p-0">
              {sourceLinks.map((link, i) => (
                <li key={`${link.url}-${i}`} className="min-w-0">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      "inline-flex max-w-full items-center gap-1.5 font-ui text-small-strong text-accent-text underline decoration-1 underline-offset-[3px] outline-none",
                      // Hueless accent: an accent link is only distinguishable
                      // from body ink by its underline, so it's not optional.
                      "transition-transform duration-instant ease-standard focus-visible:shadow-[var(--focus-ring)] active:scale-95",
                    )}
                  >
                    <Icon name="external-link" size={13} />
                    <span className="truncate">{sourceLinkLabel(link)}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <span className="mt-1 inline-flex items-center gap-1.5 font-ui text-small-strong text-text-faint">
              <Icon name="link-2-off" size={13} />
              No listing link
            </span>
          )}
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
        <Button asChild full>
          <Link href={purchaseHref}>
            <Icon name="check-check" size={17} />
            Mark purchased
          </Link>
        </Button>
      </div>
    </div>
  );
}
