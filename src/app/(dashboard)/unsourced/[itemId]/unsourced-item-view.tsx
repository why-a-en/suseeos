"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody, Foot } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { Thumb } from "@/components/ui/thumb";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ErrorDialog } from "@/components/ui/error-dialog";
import { Icon } from "@/components/icon";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader } from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { itemStatusLabel, type ItemStatus } from "@/lib/item-status";
import { UNSOURCED_REASON_LABEL } from "@/lib/unsourced";
import { cancelUnsourcedAction, retryUnsourcedAction } from "../actions";
import type { UnsourcedItem } from "../query";

const PRESS = "transition-[scale,background-color] duration-fast ease-standard";

/**
 * One Unsourced item, laid out for the call to the customer: who, how to
 * reach them, what the Supplier said, and what else on the Order is
 * already on its way. Then Support's two choices
 * (docs/adr/0013-unsourced-and-buy-sheet.md): Try again (back to the
 * Purchase Queue, with a note the Supplier sees on the line) or Cancel
 * item, which is final and only for once the customer knows.
 */
export function UnsourcedItemView({
  item,
  siblings,
  canDecide,
  handedOverLabel,
}: {
  item: UnsourcedItem;
  siblings: { id: string; status: ItemStatus; quantity: number; productName: string }[];
  /** Support and Admins decide; a Supplier only reads. */
  canDecide: boolean;
  handedOverLabel: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [note, setNote] = useState("");

  const open = item.status === "unsourced";
  const label = `${item.quantity} × ${item.productName}`;

  function run(action: () => Promise<{ ok: true } | { error: string }>, done: string) {
    startTransition(async () => {
      const res = await action();
      if ("error" in res) {
        setError(res.error);
        return;
      }
      setRetrying(false);
      setConfirmCancel(false);
      toast.success(done);
      router.push("/unsourced");
    });
  }

  return (
    <Screen>
      <TopBar backHref="/unsourced" title="Unsourced item" eyebrow={`order #${item.orderNumber}`} />
      <ScrollBody>
        <div className="mx-5 mt-3 flex items-center gap-3 rounded-md border border-line-hairline bg-surface-card p-3.5 shadow-raised">
          <Thumb src={item.imageUrl} size={56} label="product" />
          <div className="min-w-0 flex-1">
            <div className="font-ui text-body-strong text-text-strong">{item.productName}</div>
            <div className="mt-0.5 font-mono text-code text-text-muted">
              {item.selection ? `${item.selection} · ` : ""}×{item.quantity}
            </div>
          </div>
          <Badge status={itemStatusLabel(item.status)} />
        </div>

        <SectionHeader>Supplier said</SectionHeader>
        <div className="mx-5 rounded-md border border-line-hairline bg-surface-card p-3.5">
          {item.reason ? (
            <span className="inline-block rounded-xs border border-surface-invert px-1.5 font-ui text-small-strong text-text-strong">
              {UNSOURCED_REASON_LABEL[item.reason]}
            </span>
          ) : (
            <span className="font-ui text-small text-text-muted">Cancelled as can&apos;t source before reasons were recorded.</span>
          )}
          {item.note ? <p className="mt-2 border-l-2 border-surface-invert pl-3 font-ui text-body text-text-strong">{item.note}</p> : null}
          {handedOverLabel ? (
            <p className="mt-2 font-ui text-small text-text-faint">
              {item.unsourcedBy ?? "A supplier"} · {handedOverLabel}
            </p>
          ) : null}
          {item.retryNote && open ? (
            <p className="mt-3 border-t border-line-hairline pt-3 font-ui text-small text-text-body">
              <span className="font-semibold text-text-strong">Tried again before:</span> {item.retryNote}
            </p>
          ) : null}
        </div>

        <SectionHeader>Customer</SectionHeader>
        <div className="mx-5 grid rounded-md border border-line-hairline bg-surface-card">
          <div className="flex items-center justify-between gap-3 px-3.5 py-3">
            <span className="font-ui text-small text-text-faint">Name</span>
            <span className="truncate font-ui text-body-strong text-text-strong">{item.customerName}</span>
          </div>
          <a
            href={`tel:${item.customerPhone.replace(/\s+/g, "")}`}
            className={`flex items-center justify-between gap-3 border-t border-line-hairline px-3.5 py-3 text-text-strong no-underline outline-none focus-visible:shadow-[var(--focus-ring)] active:bg-surface-hover ${PRESS}`}
          >
            <span className="font-ui text-small text-text-faint">Phone</span>
            <span className="flex items-center gap-2 font-mono text-code">
              {item.customerPhone}
              <Icon name="phone" size={15} />
            </span>
          </a>
          <Link
            href={`/orders/${item.orderId}`}
            className={`flex items-center justify-between gap-3 border-t border-line-hairline px-3.5 py-3 text-text-strong no-underline outline-none focus-visible:shadow-[var(--focus-ring)] active:bg-surface-hover ${PRESS}`}
          >
            <span className="font-ui text-small text-text-faint">Order</span>
            <span className="flex items-center gap-2 font-mono text-code">
              #{item.orderNumber}
              <Icon name="chevron-right" size={15} />
            </span>
          </Link>
        </div>

        <SectionHeader>Rest of the order</SectionHeader>
        <div className="mx-5 mb-8 rounded-md border border-line-hairline bg-surface-card">
          {siblings.length === 0 ? (
            <p className="px-3.5 py-3 font-ui text-small text-text-faint">Nothing else on this order.</p>
          ) : (
            siblings.map((s, i) => (
              <div key={s.id} className={`flex items-center gap-3 px-3.5 py-2.5 ${i > 0 ? "border-t border-line-hairline" : ""}`}>
                <span className="min-w-0 flex-1 truncate font-ui text-small text-text-body">
                  {s.productName} <span className="text-text-faint">×{s.quantity}</span>
                </span>
                <Badge status={itemStatusLabel(s.status)} />
              </div>
            ))
          )}
        </div>
      </ScrollBody>

      {open && canDecide ? (
        <Foot padded className="grid gap-2">
          <Button full icon="rotate-ccw" onClick={() => setRetrying(true)} disabled={pending}>
            Try again
          </Button>
          <Button full variant="danger" onClick={() => setConfirmCancel(true)} disabled={pending}>
            Cancel item · customer told
          </Button>
        </Foot>
      ) : null}

      <Sheet open={retrying} onOpenChange={(next) => (pending ? null : setRetrying(next))}>
        <SheetContent>
          <SheetHeader title="Try again" eyebrow={label} />
          <SheetBody className="grid gap-3 pt-1">
            <p className="font-ui text-small text-text-muted">
              It goes back to the Purchase Queue, marked retry. The Supplier sees your note on the line.
            </p>
            <Textarea
              aria-label="Note for the Supplier"
              placeholder="Note for the Supplier (optional): e.g. customer is OK with Black instead"
              value={note}
              maxLength={500}
              disabled={pending}
              onChange={(e) => setNote(e.target.value)}
            />
            <p className="font-ui text-small text-text-faint">Found another seller? Add the link on the product first, so the Supplier sees it.</p>
          </SheetBody>
          <SheetFooter className="grid gap-2">
            <Button full icon="rotate-ccw" disabled={pending} onClick={() => run(() => retryUnsourcedAction(item.id, note), `${label} is back in the Purchase Queue`)}>
              {pending ? "Sending…" : "Send back to Purchase Queue"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirmCancel} onOpenChange={(next) => !next && !pending && setConfirmCancel(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {label}?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              Only once {item.customerName} knows. It comes off their order for good and can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter className="grid gap-2">
            <Button full variant="danger" disabled={pending} onClick={() => run(() => cancelUnsourcedAction(item.id), `${label} cancelled`)}>
              {pending ? "Cancelling…" : "Cancel item"}
            </Button>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </Screen>
  );
}
