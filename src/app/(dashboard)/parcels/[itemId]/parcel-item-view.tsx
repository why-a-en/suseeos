"use client";

import { itemStatusLabel } from "@/lib/item-status";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { SettingRow } from "@/components/ui/setting-row";
import { Button } from "@/components/ui/button";
import { Badge, type OrderItemStatus } from "@/components/ui/badge";
import { OrderItemRow } from "@/components/ui/order-item-row";
import { ErrorDialog } from "@/components/ui/error-dialog";
import { readinessOf, type Sibling, type SiblingStatus } from "@/lib/order-readiness";
import { markReceivedAction, markPackedAction, sendPackedItemsAction, cancelRestAction } from "../actions";
import { cancelOrderItemAction } from "../../orders/actions";
import type { ParcelStage } from "../parcels-view";

export interface ParcelItemDetail {
  id: string;
  orderId: string;
  orderNumber: string;
  quantity: number;
  status: ParcelStage;
  productName: string;
  customerName: string;
  selection: string[];
  /** Preformatted on the server — formatting a server-rendered date in a
   *  client component is a hydration mismatch (see orders/query.ts). */
  updatedLabel: string;
  /** Every item on the same Order, this one included. */
  siblings: Sibling[];
}

const NEXT: Record<Exclude<ParcelStage, "packed">, { status: OrderItemStatus; action: (id: string) => Promise<{ ok: true } | { error: string }>; verb: string }> = {
  purchased: { status: "Received", action: markReceivedAction, verb: "Mark received" },
  received: { status: "Packed", action: markPackedAction, verb: "Mark packed" },
};

const PARCEL_STAGES: readonly SiblingStatus[] = ["purchased", "received", "packed"];


/**
 * One parcel item — was a Sheet over the Parcels list.
 *
 * A page for the same reason an order row opens one: tapping a record
 * should always land on the same kind of surface, whichever list you
 * tapped it from. Every action here moves the item out of the stage you
 * were looking at, so they route back to the list rather than leaving you
 * on a detail page describing a state that no longer applies.
 *
 * "This order" lists the item's siblings, because sending is decided per
 * Order, not per item (ADR-0009): a packed item whose Order is complete is
 * sent with "Send order"; one whose Order is still waiting on something can
 * go out alone ("Send what's here") or release the Order by giving up on
 * the rest ("Cancel the rest").
 */
export function ParcelItemView({ item }: { item: ParcelItemDetail }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const readiness = readinessOf(item.siblings);
  const waitingUnits = readiness.waitingOn.reduce((n, s) => n + s.quantity, 0);

  // "Cancel the rest" is permanent and reaches items other than this one —
  // first tap arms it, a second within 3s fires. Same pattern the Purchase
  // Queue used for "Can't source".
  const [confirmingRest, setConfirmingRest] = useState(false);
  useEffect(() => {
    if (!confirmingRest) return;
    const timer = setTimeout(() => setConfirmingRest(false), 3000);
    return () => clearTimeout(timer);
  }, [confirmingRest]);

  function run(fn: () => Promise<string | null>, failure: string) {
    startTransition(async () => {
      try {
        const message = await fn();
        if (message === null) return;
        toast.success(message);
        router.push("/parcels");
      } catch (e) {
        setError(e instanceof Error ? e.message : failure);
      }
    });
  }

  function advance() {
    if (item.status === "packed") return;
    const next = NEXT[item.status];
    run(async () => {
      const res = await next.action(item.id);
      if ("error" in res) {
        setError(res.error);
        return null;
      }
      return `${item.productName} → ${next.status}`;
    }, `Couldn't move ${item.productName} to ${next.status}.`);
  }

  function send() {
    run(async () => {
      const res = await sendPackedItemsAction(item.orderId);
      if ("error" in res) {
        setError(res.error);
        return null;
      }
      return `Order ${item.orderNumber}: ${res.count} ${res.count === 1 ? "item" : "items"} sent`;
    }, "Couldn't send this order.");
  }

  function cancelTheRest() {
    if (!confirmingRest) {
      setConfirmingRest(true);
      return;
    }
    setConfirmingRest(false);
    startTransition(async () => {
      try {
        const res = await cancelRestAction(item.orderId);
        if ("error" in res) {
          setError(res.error);
          return;
        }
        toast.success(`Order ${item.orderNumber}: ${res.count} cancelled, ready to send`);
        // Stay: the Order is now ready, and "Send order" is the next tap.
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't cancel the rest of this order.");
      }
    });
  }

  // cancelOrderItemAction (orders/actions.ts) owns the rule: not once Sent,
  // not while waiting on Support's decision, and only Support or an Admin.
  function cancel() {
    run(async () => {
      const res = await cancelOrderItemAction(item.id, item.orderId);
      if ("error" in res) {
        setError(res.error);
        return null;
      }
      return `${item.productName} cancelled`;
    }, `Couldn't cancel ${item.productName}.`);
  }

  const others = item.siblings.length > 1;

  return (
    <Screen>
      <TopBar title={item.productName} eyebrow="Parcel" backHref="/parcels" />
      <ScrollBody>
        <div className="px-5 pt-3 pb-1">
          <Badge status={itemStatusLabel(item.status)} size="md" />
        </div>

        <SectionHeader>Item</SectionHeader>
        <SettingRow label="Customer">
          <span className="truncate font-ui text-body-strong text-text-strong">{item.customerName}</span>
        </SettingRow>
        <SettingRow label="Order">
          <span className="font-mono text-code text-text-strong">{item.orderNumber}</span>
        </SettingRow>
        <SettingRow label="Selection">
          <span className="truncate font-ui text-body-strong text-text-strong">
            {item.selection.length ? item.selection.join(" / ") : "—"}
          </span>
        </SettingRow>
        <SettingRow label="Quantity">
          <span className="font-ui text-body-strong text-text-strong [font-variant-numeric:tabular-nums]">×{item.quantity}</span>
        </SettingRow>
        <SettingRow label="Updated">
          <span className="font-ui text-body-strong text-text-strong">{item.updatedLabel}</span>
        </SettingRow>

        {others ? (
          <>
            <SectionHeader right={`${readiness.packed} of ${readiness.open} packed`}>This order</SectionHeader>
            {item.siblings.map((s) => {
              const linkable = s.id !== item.id && PARCEL_STAGES.includes(s.status);
              return (
                <OrderItemRow
                  key={s.id}
                  product={s.id === item.id ? `${s.productName} (this item)` : s.productName}
                  qty={s.quantity}
                  status={itemStatusLabel(s.status)}
                  note={s.status === "to_buy" && s.short ? "Short, still to buy" : undefined}
                  href={linkable ? `/parcels/${s.id}` : undefined}
                />
              );
            })}
          </>
        ) : null}

        <div className="grid gap-2 px-5 pt-5 pb-8">
          {item.status !== "packed" ? (
            <Button full icon="check" disabled={pending} onClick={advance}>
              {pending ? "Working…" : NEXT[item.status].verb}
            </Button>
          ) : readiness.ready ? (
            <Button full icon="send" disabled={pending} onClick={send}>
              {pending ? "Sending…" : others ? `Send order (${readiness.packed})` : "Send order"}
            </Button>
          ) : (
            <>
              <Button full icon="send" disabled={pending} onClick={send}>
                {pending ? "Sending…" : `Send what's here (${readiness.packed})`}
              </Button>
              <Button full variant="danger" icon={confirmingRest ? "triangle-alert" : "x"} disabled={pending} onClick={cancelTheRest}>
                {confirmingRest ? "Tap again to confirm" : `Cancel the rest (${waitingUnits})`}
              </Button>
            </>
          )}
          <Button full variant={item.status === "packed" && !readiness.ready ? "ghost" : "danger"} icon="x" disabled={pending} onClick={cancel}>
            Cancel this item
          </Button>
        </div>
      </ScrollBody>

      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </Screen>
  );
}
