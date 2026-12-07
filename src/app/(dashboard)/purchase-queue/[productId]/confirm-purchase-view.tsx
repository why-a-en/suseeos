"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { QtyDial } from "@/components/ui/qty-dial";
import { Thumb } from "@/components/ui/thumb";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorDialog } from "@/components/ui/error-dialog";
import { allocateOldestFirst } from "@/lib/allocate";
import { cn } from "@/lib/utils";
import type { Shortfall } from "@/services/purchasing";
import { recordPurchaseAction } from "../actions";
import type { PurchaseGroup } from "../query";

const SHORTFALL: { value: Shortfall; label: string }[] = [
  { value: "keep", label: "Keep in queue" },
  { value: "cant_source", label: "Can't source" },
];

/**
 * The confirm step behind a Purchase Queue card's "Mark purchased": how many
 * did you actually buy? Starts at everything, so an uneventful purchase is
 * one more tap. Changing the total re-fills the lines oldest order first;
 * any line can then be nudged by hand, and the total follows. Whatever
 * wasn't bought either stays in the queue (the default — the listing may
 * restock) or is cancelled as can't source.
 * See docs/adr/0009-partial-purchase-and-order-level-send.md.
 */
export function ConfirmPurchaseView({ group, backHref }: { group: PurchaseGroup | null; backHref: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const lines = group?.breakdown ?? [];
  const [bought, setBought] = useState<number[]>(() => lines.map((l) => l.qty));
  const [shortfall, setShortfall] = useState<Shortfall>("keep");

  if (!group) {
    return (
      <Screen>
        <TopBar backHref={backHref} title="Confirm purchase" eyebrow="confirm purchase" />
        <ScrollBody>
          <EmptyState icon="check-check" title="Nothing left to buy." body="Everything for this product was already handled." />
        </ScrollBody>
      </Screen>
    );
  }

  const total = group.totalQuantity;
  const boughtTotal = bought.reduce((n, b) => n + b, 0);
  const short = total - boughtTotal;
  const cantSource = short > 0 && shortfall === "cant_source";

  function setTotal(n: number) {
    setBought(allocateOldestFirst(lines.map((l) => l.qty), n));
  }

  function setLine(i: number, n: number) {
    setBought((prev) => prev.map((b, j) => (j === i ? n : b)));
  }

  function submit() {
    startTransition(async () => {
      try {
        const res = await recordPurchaseAction(
          lines.map((l, i) => ({ orderItemId: l.orderItemId, bought: bought[i] })),
          shortfall,
        );
        if ("error" in res) {
          setError(res.error);
          return;
        }
        const { purchased, kept, cancelled } = res.result;
        const parts = [
          purchased ? `${purchased} purchased` : null,
          kept ? `${kept} still to buy` : null,
          cancelled ? `${cancelled} can't source` : null,
        ].filter(Boolean);
        toast.success(`${group!.productName}: ${parts.join(", ")}`);
        router.push(backHref);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't record that purchase.");
      }
    });
  }

  const label =
    boughtTotal > 0
      ? `Confirm ${boughtTotal} purchased`
      : cantSource
        ? `Mark ${short} can't source`
        : "Nothing bought yet";

  return (
    <Screen>
      <TopBar backHref={backHref} title={group.productName} eyebrow="confirm purchase" />
      <ScrollBody>
        <div className="flex items-center gap-3 px-5 pt-3 pb-4">
          <Thumb src={group.imageUrl} size={56} label="product" />
          <div className="min-w-0 flex-1">
            <div className="font-mono text-label tracking-label uppercase text-text-faint">Bought</div>
            <div className="mt-1 font-ui text-small text-text-muted">
              of <span className="text-text-strong [font-variant-numeric:tabular-nums]">{total}</span> · oldest orders first
            </div>
          </div>
          <QtyDial value={boughtTotal} onChange={setTotal} min={0} max={total} label="total bought" />
        </div>

        <SectionHeader right={short > 0 ? `${short} short` : "all bought"}>Customers</SectionHeader>
        {lines.map((l, i) => {
          const lineShort = l.qty - bought[i];
          return (
            <div key={l.orderItemId} className="flex items-center gap-3 border-b border-line-hairline px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate font-ui text-body-strong text-text-strong">{l.customer}</div>
                <div className="mt-0.5 truncate font-ui text-small text-text-muted">
                  {l.selection ? `${l.selection}  ·  ` : ""}
                  <span className="[font-variant-numeric:tabular-nums]">ordered ×{l.qty}</span>
                  {l.short ? "  ·  already short" : ""}
                </div>
                <div
                  className={cn(
                    "mt-0.5 font-mono text-label tracking-label uppercase",
                    lineShort > 0 ? "text-text-strong" : "text-text-faint",
                  )}
                >
                  {lineShort > 0 ? `${lineShort} short` : "full"}
                </div>
              </div>
              <QtyDial value={bought[i]} onChange={(n) => setLine(i, n)} min={0} max={l.qty} label={`${l.customer}'s quantity`} />
            </div>
          );
        })}

        {short > 0 ? (
          <>
            <SectionHeader className="mt-3">The {short} short</SectionHeader>
            <div className="px-5 pb-1">
              <SegmentedControl options={SHORTFALL} value={shortfall} onChange={setShortfall} />
              <p className="mt-2 font-ui text-small text-text-muted">
                {shortfall === "keep"
                  ? "They stay in this queue, marked short, for when the listing restocks. Packed items from the same order wait for them."
                  : "They're cancelled and listed under Unsourced, so Support can tell the customer. This can't be undone."}
              </p>
            </div>
          </>
        ) : null}

        <div className="grid gap-2 px-5 pt-5 pb-10">
          <Button
            full
            variant={boughtTotal === 0 && cantSource ? "danger" : "primary"}
            icon={boughtTotal === 0 && cantSource ? "x" : "check-check"}
            disabled={pending || (boughtTotal === 0 && !cantSource)}
            onClick={submit}
          >
            {pending ? "Saving…" : label}
          </Button>
          {boughtTotal > 0 && cantSource ? (
            <p className="text-center font-ui text-small text-text-muted">and cancels {short} as can&apos;t source</p>
          ) : null}
        </div>
      </ScrollBody>

      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </Screen>
  );
}
