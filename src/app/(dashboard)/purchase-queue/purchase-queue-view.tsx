"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryState } from "nuqs";
import { toast } from "sonner";
import { Screen, ScrollBody, Toolbar, Foot } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SearchField } from "@/components/ui/search-field";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { Stat, StatStrip } from "@/components/ui/stat-strip";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorDialog } from "@/components/ui/error-dialog";
import { Thumb } from "@/components/ui/thumb";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/icon";
import { dateWindowSentence, type DateWindow } from "@/lib/date-range";
import { byCombination, unitsBought, type DraftPurchase } from "@/lib/draft-purchase";
import { useDraftPurchase } from "@/lib/use-draft-purchase";
import { cn } from "@/lib/utils";
import { markUnsourcedAction, undoUnsourcedAction } from "./actions";
import { BuySheet, type HandOver } from "./buy-sheet";
import type { PurchaseGroup, PurchaseLine } from "./query";

/**
 * The Purchase Queue: one row per Product still to buy, and a buy sheet
 * for working through them one at a time
 * (docs/adr/0013-unsourced-and-buy-sheet.md).
 *
 * The row says what to pick ("Black ×3 · Cream ×1") so it reads at a
 * glance; tapping it opens the sheet with the photos, links and actions.
 * "Mark bought" keeps how many were bought (docs/adr/0014-draft-purchase.md)
 * and returns here; together they are then recorded as one Purchase. "Skip" walks
 * the list in the order it was showing when the sheet opened, so a refresh
 * behind the sheet can't make it jump.
 *
 * The open sheet lives in the URL (?buy=<productId>, pushed to history), so
 * the phone's back gesture closes it instead of leaving the screen.
 */
export function PurchaseQueueView({
  groups,
  allLines,
  draftKey,
  window: dateWindow,
  isTab,
  windowQuery,
  roleLabel,
}: {
  groups: PurchaseGroup[];
  /** Every Product's To buy lines, whatever the date window: the draft keeps
   *  what was added before the list was filtered. */
  allLines: PurchaseLine[];
  draftKey: string;
  window: DateWindow;
  /** True for the Supplier, whose own tab this is; false for an Admin, who
   *  reaches it as a Home shortcut instead and needs a way back. */
  isTab: boolean;
  /** The current date window as a query string, carried to the
   *  record step
   *  so its way back returns to the same list. */
  windowQuery: string;
  /** The viewer's role, for the eyebrow, as on Home. */
  roleLabel: string;
}) {
  const [q, setQ] = useState("");
  const { draft, setDraft, ready } = useDraftPurchase(draftKey);
  const [openedLinks, setOpenedLinks] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [buyId, setBuyId] = useQueryState("buy", { history: "push" });
  // The list's order when the sheet opened — "next" walks this, not the
  // live list, so a product vanishing behind the sheet doesn't reshuffle it.
  const [snapshot, setSnapshot] = useState<string[]>([]);
  // The last hand-over to Support, shown with its Undo at the top of the
  // next product in the sheet (see BuySheet's `notice`).
  const [handover, setHandover] = useState<{ ids: string[]; text: string; undoing: boolean } | null>(null);

  const rangeLabel = dateWindowSentence(dateWindow);
  const dateFiltered = dateWindow.custom || dateWindow.range !== "all";
  const filtered = groups.filter((g) => g.productName.toLowerCase().includes(q.toLowerCase()));
  const totalUnits = groups.reduce((n, g) => n + g.totalQuantity, 0);
  const byId = new Map(groups.map((g) => [g.productId, g]));

  const boughtUnits = unitsBought(draft, allLines);
  const hasBought = (productId: string) => unitsBought(draft, byId.get(productId)?.breakdown ?? []) > 0;

  const order = snapshot.length ? snapshot : filtered.map((g) => g.productId);
  const current = buyId ? byId.get(buyId) : undefined;

  /** The next product after `from` that's still in the queue and not
   *  in the draft, wrapping round to the top once. */
  function nextAfter(from: string): string | null {
    const start = order.indexOf(from);
    for (let step = 1; step < order.length; step++) {
      const id = order[(start + step) % order.length];
      if (byId.has(id) && !hasBought(id)) return id;
    }
    return null;
  }

  function open(productId: string) {
    setSnapshot(filtered.map((g) => g.productId));
    void setBuyId(productId);
  }

  function close() {
    setSnapshot([]);
    setHandover(null);
    // Back, rather than writing ?buy= away, so the history entry the sheet
    // pushed is used up and the phone's back gesture isn't needed twice.
    if (typeof window !== "undefined" && window.history.length > 1) window.history.back();
    else void setBuyId(null);
  }

  function goNext(from: string) {
    const next = nextAfter(from);
    // Replace, not push: moving through products is one visit to the sheet,
    // and back should close it, not step backwards through every product.
    if (next) void setBuyId(next, { history: "replace" });
    else close();
  }

  function changeDraft(next: DraftPurchase) {
    setDraft(next);
    close();
  }

  async function sendToSupport(group: PurchaseGroup, handOver: HandOver): Promise<boolean> {
    const res = await markUnsourcedAction(handOver.lines, handOver.reason, handOver.note);
    if ("error" in res) {
      setError(res.error);
      return false;
    }
    if (handOver.draft) setDraft(handOver.draft);
    const ids = res.orderItemIds;
    const text = `${res.units} × ${group.productName} sent to Support`;
    if (!handOver.all || nextAfter(group.productId)) {
      setHandover({ ids, text, undoing: false });
    } else {
      // The sheet closes, so the toast is reachable; give it time for Undo.
      toast.success(text, {
        description: "They'll decide with the customer.",
        duration: 10_000,
        action: { label: "Undo", onClick: () => void undo(ids) },
      });
    }
    // Some of this Product is still to be dealt with: stay on it.
    if (handOver.all) goNext(group.productId);
    return true;
  }

  async function undo(ids: string[]) {
    setHandover((h) => (h ? { ...h, undoing: true } : h));
    const res = await undoUnsourcedAction(ids);
    setHandover(null);
    if ("error" in res) setError(res.error);
    else toast.success("Back in the queue");
  }

  const position = current ? order.indexOf(current.productId) + 1 : 0;

  return (
    <Screen wide>
      {isTab ? (
        <TopBar brand title="To purchase" eyebrow={roleLabel} />
      ) : (
        <TopBar backHref="/home" title="To purchase" eyebrow={roleLabel} />
      )}
      <ScrollBody>
        {/* Tablet: a centred column, the queue as two columns of cards. */}
        <div className="md:mx-auto md:max-w-[960px] md:px-3">
          <StatStrip className="mt-4 mb-1">
            <Stat value={totalUnits} label="units to buy" />
            <Stat value={groups.length} label="products" />
          </StatStrip>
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
            <ul className="list-none pb-12 md:grid md:grid-cols-2 md:gap-3 md:px-5">
              {filtered.map((g) => (
                <QueueRow key={g.productId} group={g} bought={unitsBought(draft, g.breakdown)} onOpen={() => open(g.productId)} />
              ))}
            </ul>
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
        </div>
      </ScrollBody>
      {boughtUnits > 0 ? (
        <Foot padded>
          <Button asChild full className="md:mx-auto md:flex md:max-w-(--content-readable)">
            <Link href={`/purchase-queue/record${windowQuery}`}>
              <Icon name="receipt-text" size={17} />
              Record purchase · {boughtUnits} bought
            </Link>
          </Button>
        </Foot>
      ) : null}

      {current && ready ? (
        <BuySheet
          key={current.productId}
          group={current}
          position={position}
          count={order.length}
          draft={draft}
          hasNext={nextAfter(current.productId) !== null}
          openedLinks={openedLinks}
          onLinkOpened={(url) => setOpenedLinks((prev) => new Set(prev).add(url))}
          onDraftChange={changeDraft}
          onNext={() => {
            setHandover(null);
            goNext(current.productId);
          }}
          onClose={close}
          onSendToSupport={(handOver) => sendToSupport(current, handOver)}
          notice={
            handover
              ? { text: handover.text, undoing: handover.undoing, onUndo: () => void undo(handover.ids), onDismiss: () => setHandover(null) }
              : null
          }
        />
      ) : null}

      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </Screen>
  );
}

/** One Product in the queue: what to pick, and how many. A full-bleed row,
 *  so press highlights rather than scales (CLAUDE.md "Every press is felt"). */
function QueueRow({ group, bought, onOpen }: { group: PurchaseGroup; bought: number; onOpen: () => void }) {
  const tally = byCombination(group.breakdown);
  const short = group.breakdown.filter((l) => l.short).length;
  const retry = group.breakdown.filter((l) => l.retryNote).length;
  return (
    <li className="border-t border-line-hairline first:border-t-0 md:border-t-0">
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "flex w-full cursor-pointer items-center gap-3 bg-transparent px-5 py-3 text-left outline-none transition-colors duration-fast ease-standard active:bg-surface-hover focus-visible:shadow-[var(--focus-ring)]",
          // Tablet: a card in a two-column grid, so press scales instead.
          "md:h-full md:rounded-md md:border md:border-line-hairline md:bg-surface-card md:px-4 md:transition-[transform,background-color] md:active:scale-[0.985]",
        )}
      >
        <span className="relative">
          <Thumb src={group.imageUrl} size={52} label="product" />
          {bought > 0 ? (
            <span className="absolute -right-1.5 -bottom-1.5 flex size-5 items-center justify-center rounded-full border-2 border-surface-page bg-accent text-accent-ink">
              <Icon name="check" size={11} strokeWidth={3} />
            </span>
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-ui text-body-strong text-text-strong">{group.productName}</span>
          <span className="mt-0.5 block truncate font-mono text-code text-text-muted">
            {tally.map((t) => `${t.label} ×${t.needed}`).join(" · ")}
          </span>
          {bought || short || retry ? (
            <span className="mt-1 flex flex-wrap gap-1">
              {bought ? <RowTag strong>{bought} of {group.totalQuantity} bought</RowTag> : null}
              {retry ? <RowTag strong>retry</RowTag> : null}
              {short ? <RowTag>{short} short</RowTag> : null}
            </span>
          ) : null}
        </span>
        <span className="text-right">
          <span className="block font-ui text-metric-md tracking-metric text-text-strong [font-variant-numeric:tabular-nums]">{group.totalQuantity}</span>
          <span className="mt-0.5 block font-mono text-label tracking-label uppercase text-text-faint">to buy</span>
        </span>
      </button>
    </li>
  );
}

function RowTag({ children, strong = false }: { children: React.ReactNode; strong?: boolean }) {
  return (
    <span
      className={cn(
        "rounded-xs border px-1.5 font-mono text-label tracking-label uppercase",
        strong ? "border-surface-invert text-text-strong" : "border-line-strong text-text-muted",
      )}
    >
      {children}
    </span>
  );
}
