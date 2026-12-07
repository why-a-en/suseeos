"use client";

import { useState, useTransition, type FormEvent } from "react";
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
import { PurchaseDetailsFields, readPurchaseDetails } from "../../purchases/purchase-details-fields";
import { recordPurchaseAction } from "../actions";
import type { PurchaseGroup } from "../query";

const SHORTFALL: { value: Shortfall; label: string }[] = [
  { value: "keep", label: "Keep in queue" },
  { value: "cant_source", label: "Can't source" },
];

/**
 * The record step behind the Purchase Queue's "Record purchase": one real
 * checkout, spanning every Product picked on the queue.
 *
 * Per Product, how many were actually bought — starts at everything, so an
 * uneventful purchase needs no changes. Changing a Product's total re-fills
 * its lines oldest order first; any line can then be nudged by hand, and
 * the total follows. Whatever wasn't bought either stays in the queue (the
 * default — the listing may restock) or goes to Support as Unsourced (ADR-0013)
 * (docs/adr/0009-partial-purchase-and-order-level-send.md).
 *
 * Then the checkout itself: total paid (required), invoice photo (can come
 * later), the shop's order number and the day — saved as one Purchase
 * that every bought line points at (docs/adr/0011-purchase-records.md).
 */
export function RecordPurchaseView({
  groups,
  backHref,
  today,
}: {
  groups: PurchaseGroup[];
  backHref: string;
  today: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [bought, setBought] = useState<Record<string, number[]>>(() =>
    Object.fromEntries(groups.map((g) => [g.productId, g.breakdown.map((l) => l.qty)])),
  );
  const [shortfall, setShortfall] = useState<Shortfall>("keep");

  if (groups.length === 0) {
    return (
      <Screen>
        <TopBar backHref={backHref} title="Record purchase" eyebrow="purchase" />
        <ScrollBody>
          <EmptyState icon="check-check" title="Nothing left to buy." body="Everything you picked was already handled." />
        </ScrollBody>
      </Screen>
    );
  }

  const total = groups.reduce((n, g) => n + g.totalQuantity, 0);
  const boughtTotal = groups.reduce((n, g) => n + bought[g.productId].reduce((m, b) => m + b, 0), 0);
  const short = total - boughtTotal;
  const cantSource = short > 0 && shortfall === "cant_source";

  function setGroupTotal(group: PurchaseGroup, n: number) {
    setBought((prev) => ({ ...prev, [group.productId]: allocateOldestFirst(group.breakdown.map((l) => l.qty), n) }));
  }

  function setLine(productId: string, i: number, n: number) {
    setBought((prev) => ({ ...prev, [productId]: prev[productId].map((b, j) => (j === i ? n : b)) }));
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const details = boughtTotal > 0 ? readPurchaseDetails(new FormData(e.currentTarget)) : null;
    const lines = groups.flatMap((g) =>
      g.breakdown.map((l, i) => ({ orderItemId: l.orderItemId, bought: bought[g.productId][i] })),
    );
    startTransition(async () => {
      try {
        const res = await recordPurchaseAction(lines, shortfall, details);
        if ("error" in res) {
          setError(res.error);
          return;
        }
        const { purchased, kept, unsourced, purchaseId } = res.result;
        const parts = [
          purchased ? `${purchased} purchased` : null,
          kept ? `${kept} still to buy` : null,
          unsourced ? `${unsourced} sent to Support` : null,
        ].filter(Boolean);
        toast.success(
          purchaseId ? `Purchase recorded: ${parts.join(", ")}` : parts.join(", "),
          purchaseId ? { action: { label: "View", onClick: () => router.push(`/purchases/${purchaseId}`) } } : undefined,
        );
        router.push(backHref);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't record that purchase.");
      }
    });
  }

  const label =
    boughtTotal > 0
      ? `Save purchase · ${boughtTotal} bought`
      : cantSource
        ? `Send ${short} to Support`
        : "Nothing bought yet";

  return (
    <Screen>
      <TopBar
        backHref={backHref}
        title="Record purchase"
        eyebrow={`${groups.length} ${groups.length === 1 ? "product" : "products"}`}
      />
      <ScrollBody>
        <form onSubmit={submit}>
          {groups.map((group) => {
            const lines = bought[group.productId];
            const groupBought = lines.reduce((n, b) => n + b, 0);
            const groupShort = group.totalQuantity - groupBought;
            return (
              <section key={group.productId} className="pb-2">
                <div className="flex items-center gap-3 border-b border-line-hairline px-5 pt-3 pb-3">
                  <Thumb src={group.imageUrl} size={48} label="product" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-ui text-body-strong text-text-strong">{group.productName}</div>
                    <div className="mt-0.5 font-ui text-small text-text-muted">
                      bought of{" "}
                      <span className="text-text-strong [font-variant-numeric:tabular-nums]">{group.totalQuantity}</span>
                      {groupShort > 0 ? ` · ${groupShort} short` : ""}
                    </div>
                  </div>
                  <QtyDial
                    value={groupBought}
                    onChange={(n) => setGroupTotal(group, n)}
                    min={0}
                    max={group.totalQuantity}
                    label={`${group.productName} bought`}
                  />
                </div>
                {group.breakdown.map((l, i) => {
                  const lineShort = l.qty - lines[i];
                  return (
                    <div
                      key={l.orderItemId}
                      className="flex items-center gap-3 border-b border-line-hairline bg-surface-sunken px-5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-ui text-small-strong text-text-strong">{l.customer}</div>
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
                      <QtyDial
                        value={lines[i]}
                        onChange={(n) => setLine(group.productId, i, n)}
                        min={0}
                        max={l.qty}
                        label={`${l.customer}'s quantity`}
                      />
                    </div>
                  );
                })}
              </section>
            );
          })}

          {short > 0 ? (
            <>
              <SectionHeader className="mt-3">The {short} short</SectionHeader>
              <div className="px-5 pb-1">
                <SegmentedControl options={SHORTFALL} value={shortfall} onChange={setShortfall} />
                <p className="mt-2 font-ui text-small text-text-muted">
                  {shortfall === "keep"
                    ? "They stay in the queue, marked short, for when the listing restocks. Packed items from the same order wait for them."
                    : "They go to Support as Unsourced. Support talks to the customer, then sends them back to buy or cancels them."}
                </p>
              </div>
            </>
          ) : null}

          {/* No checkout to describe when nothing was bought — a pure
              can't-source records no Purchase. Kept mounted but hidden so
              what was typed survives dialling a total to 0 and back.
              Disabled as well as hidden: a disabled fieldset's required
              total is skipped by the browser's validation, and isn't
              read into the FormData. */}
          <fieldset hidden={boughtTotal === 0} disabled={boughtTotal === 0} className="m-0 min-w-0 border-0 p-0">
            <SectionHeader className="mt-3">Checkout</SectionHeader>
            <div className="px-5 pt-1">
              <PurchaseDetailsFields today={today} onUploadingChange={setUploading} />
            </div>
          </fieldset>

          <div className="grid gap-2 px-5 pt-5 pb-10">
            <Button
              type="submit"
              full
              variant={boughtTotal === 0 && cantSource ? "danger" : "primary"}
              icon={boughtTotal === 0 && cantSource ? "x" : "check-check"}
              disabled={pending || uploading || (boughtTotal === 0 && !cantSource)}
            >
              {pending ? "Saving…" : uploading ? "Uploading photos…" : label}
            </Button>
            {boughtTotal > 0 && cantSource ? (
              <p className="text-center font-ui text-small text-text-muted">and sends {short} to Support</p>
            ) : null}
          </div>
        </form>
      </ScrollBody>

      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </Screen>
  );
}
