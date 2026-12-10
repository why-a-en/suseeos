"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { Thumb } from "@/components/ui/thumb";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorDialog } from "@/components/ui/error-dialog";
import { byCombination, boughtOf, setBought, unitsBought } from "@/lib/draft-purchase";
import { useDraftPurchase } from "@/lib/use-draft-purchase";
import { PurchaseDetailsFields, readPurchaseDetails } from "../../purchases/purchase-details-fields";
import { recordPurchaseAction } from "../actions";
import type { PurchaseGroup } from "../query";
import Loading from "./loading";

/**
 * What was bought so far, then the checkout (total paid, invoice
 * photos, order number, day), saved as one Purchase that every bought line
 * points at (docs/adr/0011-purchase-records.md).
 *
 * Quantities aren't edited here; tapping a Product reopens its buy sheet.
 * Only what's in the draft is sent, so whatever couldn't be bought simply
 * stays To buy (docs/adr/0014-draft-purchase.md).
 */
export function RecordPurchaseView({
  groups,
  draftKey,
  backHref,
  today,
}: {
  /** Everything still To buy; the draft picks its lines out of it. */
  groups: PurchaseGroup[];
  draftKey: string;
  backHref: string;
  today: string;
}) {
  const router = useRouter();
  const { draft, setDraft, ready } = useDraftPurchase(draftKey);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState(false);

  // The draft is on the device, so the server can't render it. Saving empties
  // it, and the empty state shouldn't flash on the way back to the queue.
  if (!ready || saved) return <Loading />;

  const products = groups
    .map((group) => ({ group, units: unitsBought(draft, group.breakdown) }))
    .filter((p) => p.units > 0);
  const units = products.reduce((n, p) => n + p.units, 0);
  // In the draft, but no longer To buy: cancelled, cut down, or recorded by
  // someone else. Worth saying, because it may already be paid for.
  const dropped = Object.values(draft).reduce((n, qty) => n + qty, 0) - units;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const details = readPurchaseDetails(new FormData(e.currentTarget));
    const lines = products.flatMap((p) =>
      p.group.breakdown.flatMap((l) => {
        const bought = boughtOf(draft, l);
        return bought > 0 ? [{ orderItemId: l.orderItemId, bought }] : [];
      }),
    );
    startTransition(async () => {
      try {
        const res = await recordPurchaseAction(lines, "keep", details);
        if ("error" in res) {
          setError(res.error);
          // Usually a line changed under us: show the draft as it is now.
          router.refresh();
          return;
        }
        const { purchased, purchaseId } = res.result;
        setSaved(true);
        setDraft({});
        toast.success(`Purchase recorded: ${purchased} bought`, {
          action: { label: "View", onClick: () => router.push(`/purchases/${purchaseId}`) },
        });
        router.push(backHref);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't record that purchase.");
      }
    });
  }

  return (
    <Screen>
      <TopBar
        backHref={backHref}
        title="Record purchase"
        eyebrow={`${products.length} ${products.length === 1 ? "product" : "products"}`}
      />
      <ScrollBody>
        {dropped > 0 ? (
          <p
            role="status"
            className="mx-5 mt-3 mb-1 rounded-sm border border-line-strong bg-surface-raised px-3 py-2 font-ui text-small text-text-body"
          >
            {dropped} you marked bought {dropped === 1 ? "is" : "are"} no longer on the list and won&apos;t be recorded. If you already
            paid, tell your team.
          </p>
        ) : null}
        {products.length === 0 ? (
          <EmptyState icon="receipt-text" title="Nothing bought yet." body="Open a product, buy it, then mark how many you got." />
        ) : (
          <form onSubmit={submit}>
            <ul className="list-none">
              {products.map(({ group, units: bought }) => {
                const short = group.totalQuantity - bought;
                return (
                  <li key={group.productId} className="flex items-center border-b border-line-hairline pr-3">
                    <Link
                      href={`/purchase-queue?buy=${group.productId}`}
                      className="ds-nav-link flex min-w-0 flex-1 items-center gap-3 py-3 pr-2 pl-5 outline-none transition-colors duration-fast ease-standard active:bg-surface-hover focus-visible:shadow-[var(--focus-ring)]"
                    >
                      <Thumb src={group.imageUrl} size={52} label="product" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-ui text-body-strong text-text-strong">{group.productName}</span>
                        <span className="mt-0.5 block font-mono text-code text-text-muted">
                          {byCombination(group.breakdown)
                            .map((c) => ({ label: c.label, qty: unitsBought(draft, c.lines) }))
                            .filter((c) => c.qty > 0)
                            .map((c) => `${c.label} ×${c.qty}`)
                            .join(" · ")}
                        </span>
                        {short > 0 ? (
                          <span className="mt-0.5 block font-ui text-small text-text-muted">
                            {short} more {short === 1 ? "stays" : "stay"} on the list
                          </span>
                        ) : null}
                      </span>
                      <span className="font-ui text-metric-md tracking-metric text-text-strong [font-variant-numeric:tabular-nums]">
                        ×{bought}
                      </span>
                    </Link>
                    <IconButton
                      type="button"
                      icon="x"
                      label={`Remove ${group.productName}`}
                      size="icon-sm"
                      disabled={pending}
                      onClick={() => setDraft(setBought(draft, group.breakdown, 0))}
                    />
                  </li>
                );
              })}
            </ul>

            <SectionHeader className="mt-3">Checkout</SectionHeader>
            <div className="px-5 pt-1">
              <PurchaseDetailsFields today={today} onUploadingChange={setUploading} />
            </div>
            <div className="px-5 pt-5 pb-10">
              <Button type="submit" full icon="check-check" disabled={pending || uploading}>
                {pending ? "Saving…" : uploading ? "Uploading photos…" : `Save purchase · ${units} bought`}
              </Button>
            </div>
          </form>
        )}
      </ScrollBody>

      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </Screen>
  );
}
