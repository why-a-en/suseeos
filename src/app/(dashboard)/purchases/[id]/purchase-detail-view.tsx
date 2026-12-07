"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { SettingRow } from "@/components/ui/setting-row";
import { Row } from "@/components/ui/row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ImageViewer } from "@/components/ui/image-viewer";
import { ErrorDialog } from "@/components/ui/error-dialog";
import { Icon } from "@/components/icon";
import { itemStatusLabel } from "@/lib/item-status";
import { parseISODay } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import { PurchaseDetailsFields, readPurchaseDetails } from "../purchase-details-fields";
import { formatMMK, platformLabel } from "../format";
import { updatePurchaseAction } from "../actions";
import type { PurchaseDetail } from "../query";

const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

/** One Purchase: the invoice up top (or the prompt to add it — the usual
 *  reason anyone opens this screen), the checkout's facts, then the Order
 *  Items it bought, each linking to its Order. "Edit" swaps the facts for
 *  the same fields the record step used. */
export function PurchaseDetailView({
  purchase,
  today,
}: {
  purchase: PurchaseDetail & { recordedLabel: string };
  today: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const units = purchase.items.reduce((n, i) => n + i.quantity, 0);
  const day = parseISODay(purchase.purchasedOn);
  const title = `${platformLabel(purchase.platform)}${purchase.platformOrderRef ? ` #${purchase.platformOrderRef}` : ""}`;

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const details = readPurchaseDetails(new FormData(e.currentTarget), purchase.photos);
    startTransition(async () => {
      try {
        const res = await updatePurchaseAction(purchase.id, details);
        if ("error" in res) {
          setError(res.error);
          return;
        }
        toast.success("Purchase updated");
        setEditing(false);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't save this purchase.");
      }
    });
  }

  return (
    <Screen>
      {editing ? (
        <TopBar onBack={() => setEditing(false)} title="Edit purchase" eyebrow={title} />
      ) : (
        <TopBar
          backHref="/purchases"
          title={title}
          eyebrow="purchase"
          right={
            <Button variant="ghost" size="sm" icon="pencil" onClick={() => setEditing(true)}>
              Edit
            </Button>
          }
        />
      )}
      <ScrollBody>
        {editing ? (
          <form onSubmit={save} className="grid gap-5 px-5 pt-3 pb-10">
            <PurchaseDetailsFields
              today={today}
              onUploadingChange={setUploading}
              photos={purchase.photos}
              initial={{
                totalAmount: purchase.totalAmount,
                platform: purchase.platform,
                platformOrderRef: purchase.platformOrderRef,
                purchasedOn: purchase.purchasedOn,
              }}
            />
            <div className="grid gap-2">
              <Button type="submit" full icon="check" disabled={pending || uploading}>
                {pending ? "Saving…" : uploading ? "Uploading photos…" : "Save changes"}
              </Button>
              <Button type="button" variant="ghost" full onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="px-5 pt-3 pb-4">
              {purchase.photos.length > 0 ? (
                // One photo fills the width; several scroll sideways, each
                // opening the viewer at itself.
                <ul className="flex list-none snap-x snap-mandatory gap-2.5 overflow-x-auto p-0">
                  {purchase.photos.map((p, i) => (
                    <li
                      key={p.id}
                      className={cn("shrink-0 snap-start", purchase.photos.length === 1 ? "w-full" : "w-[72%]")}
                    >
                      <button
                        type="button"
                        onClick={() => setViewing(i)}
                        aria-label={`View invoice photo ${i + 1} of ${purchase.photos.length}`}
                        className="block w-full overflow-hidden rounded-md border border-line-hairline bg-surface-sunken outline-none transition-transform duration-fast ease-standard active:scale-[0.985] focus-visible:shadow-[var(--focus-ring)]"
                      >
                        {/* R2 public URL; a plain <img>, as in ImageUploadField. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.url} alt="" className="h-72 w-full object-contain" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-line-strong px-5 py-6 text-center">
                  <Icon name="image-off" size={22} color="var(--color-text-faint)" />
                  <div className="font-ui text-small text-text-muted">No invoice photos yet.</div>
                  <Button size="sm" variant="secondary" icon="plus" onClick={() => setEditing(true)}>
                    Add photos
                  </Button>
                </div>
              )}
            </div>

            <SectionHeader>Checkout</SectionHeader>
            <SettingRow label="Total paid">
              <span className="font-ui text-body-strong text-text-strong [font-variant-numeric:tabular-nums]">
                {formatMMK(purchase.totalAmount)}
              </span>
            </SettingRow>
            <SettingRow label="Date">
              <span className="font-ui text-body-strong text-text-strong">{day ? DAY.format(day) : purchase.purchasedOn}</span>
            </SettingRow>
            <SettingRow label="Bought on">
              <span className="font-ui text-body-strong text-text-strong">{platformLabel(purchase.platform)}</span>
            </SettingRow>
            <SettingRow label="Order no.">
              <span className="truncate font-mono text-code text-text-strong">{purchase.platformOrderRef ?? "—"}</span>
            </SettingRow>
            <SettingRow label="Bought by" hint={`Recorded ${purchase.recordedLabel}`}>
              <span className="truncate font-ui text-body-strong text-text-strong">{purchase.buyerName ?? "—"}</span>
            </SettingRow>

            <SectionHeader right={`${units} ${units === 1 ? "unit" : "units"}`} className="mt-3">
              Items
            </SectionHeader>
            {purchase.items.map((item) => (
              <Row key={item.orderItemId} href={`/orders/${item.orderId}`}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-ui text-body-strong text-text-strong">
                    {item.productName} <span className="font-normal text-text-faint">×{item.quantity}</span>
                  </span>
                  <span className="mt-0.5 block truncate font-ui text-small text-text-faint">
                    {item.customer} · #{item.orderNumber}
                    {item.selection ? ` · ${item.selection}` : ""}
                  </span>
                </span>
                <Badge status={itemStatusLabel(item.status)} />
                <Icon name="chevron-right" size={16} color="var(--color-text-faint)" />
              </Row>
            ))}
            <div className="pb-12" />
          </>
        )}
      </ScrollBody>

      <ImageViewer images={purchase.photos.map((p) => p.url)} index={viewing} onIndexChange={setViewing} title="Invoice photos" />
      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </Screen>
  );
}
