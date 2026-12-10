"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody } from "@/components/ui/screen";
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
import { itemStatusLabel } from "@/lib/item-status";
import { UNSOURCED_REASON_LABEL } from "@/lib/unsourced";
import { cancelUnsourcedAction, retryUnsourcedAction } from "../../actions";
import type { OrderSibling, UnsourcedItem } from "../../query";

type FollowUpItem = UnsourcedItem & { reported: string | null };

const label = (item: UnsourcedItem) => `${item.quantity} × ${item.productName}`;

/**
 * Laid out for the call: the phone first, then each item the customer can't
 * get with its own decision, then what is still on its way. Try again goes
 * back to the Purchase Queue and needs a note, so the Supplier knows what to
 * do differently. Cancel item is final, once the customer knows.
 */
export function FollowUpView({
  customerName,
  customerPhone,
  waiting,
  items,
  stillComing,
  canDecide,
}: {
  customerName: string;
  customerPhone: string;
  waiting: string | null;
  items: FollowUpItem[];
  stillComing: OrderSibling[];
  /** Support and Admins decide; a Supplier only reads. */
  canDecide: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<FollowUpItem | null>(null);
  const [cancelling, setCancelling] = useState<FollowUpItem | null>(null);
  const [note, setNote] = useState("");

  function run(action: () => Promise<{ ok: true } | { error: string }>, done: string) {
    const last = items.length === 1;
    startTransition(async () => {
      const res = await action();
      if ("error" in res) {
        setError(res.error);
        return;
      }
      setRetrying(null);
      setCancelling(null);
      toast.success(done);
      if (last) router.push("/unsourced");
    });
  }

  return (
    <Screen>
      <TopBar backHref="/unsourced" title={customerName} eyebrow={waiting ? `reported ${waiting}` : undefined} />
      <ScrollBody>
        <a
          href={`tel:${customerPhone.replace(/\s+/g, "")}`}
          className="mx-5 mt-4 flex min-h-13 items-center justify-between gap-3 rounded-md border border-line-strong bg-surface-card px-4 font-ui text-body-strong text-text-strong no-underline outline-none transition-[scale,background-color] duration-fast ease-standard focus-visible:shadow-[var(--focus-ring)] active:scale-[0.985] active:bg-surface-hover"
        >
          <span className="font-mono text-code">{customerPhone}</span>
          <span className="flex items-center gap-2">
            <Icon name="phone" size={17} />
            Call
          </span>
        </a>

        <SectionHeader className="mt-2">Can&apos;t get</SectionHeader>
        <ul className="grid list-none gap-3 px-5">
          {items.map((item) => (
            <li key={item.id} className="rounded-md border border-line-hairline bg-surface-card p-3.5">
              <div className="flex items-center gap-3">
                <Thumb src={item.imageUrl} size={52} label="product" />
                <div className="min-w-0 flex-1">
                  <div className="font-ui text-body-strong text-text-strong">{item.productName}</div>
                  <div className="mt-0.5 font-mono text-code text-text-muted">
                    {item.selection ? `${item.selection} · ` : ""}×{item.quantity}
                  </div>
                </div>
              </div>

              {item.reason ? (
                <span className="mt-3 inline-block rounded-xs border border-surface-invert px-1.5 font-ui text-small-strong text-text-strong">
                  {UNSOURCED_REASON_LABEL[item.reason]}
                </span>
              ) : null}
              {item.note ? <p className="mt-1.5 font-ui text-body text-text-strong">“{item.note}”</p> : null}
              {item.retryNote ? (
                <p className="mt-1.5 font-ui text-small text-text-body">
                  <span className="font-semibold text-text-strong">Tried again before:</span> {item.retryNote}
                </p>
              ) : null}
              {item.reported ? <p className="mt-1.5 font-ui text-small text-text-faint">{item.reported}</p> : null}

              <Link
                href={`/orders/${item.orderId}`}
                className="-mx-3.5 mt-3 flex min-h-11 items-center justify-between gap-3 border-t border-line-hairline px-3.5 text-text-strong no-underline outline-none transition-colors duration-fast ease-standard focus-visible:shadow-[var(--focus-ring)] active:bg-surface-hover"
              >
                <span className="font-ui text-small text-text-faint">Order</span>
                <span className="flex items-center gap-2 font-mono text-code">
                  #{item.orderNumber}
                  <Icon name="chevron-right" size={15} />
                </span>
              </Link>

              {canDecide ? (
                <div className="mt-1 grid grid-cols-2 gap-2">
                  <Button
                    full
                    variant="secondary"
                    className="px-2"
                    disabled={pending}
                    aria-label={`Try again: ${label(item)}`}
                    onClick={() => {
                      setNote("");
                      setRetrying(item);
                    }}
                  >
                    Try again
                  </Button>
                  <Button full variant="danger" disabled={pending} aria-label={`Cancel item: ${label(item)}`} onClick={() => setCancelling(item)}>
                    Cancel item
                  </Button>
                </div>
              ) : (
                <p className="mt-1 font-ui text-small text-text-muted">Support is asking the customer.</p>
              )}
            </li>
          ))}
        </ul>

        <SectionHeader className="mt-3">Still coming</SectionHeader>
        <div className="mx-5 mb-8 rounded-md border border-line-hairline bg-surface-card">
          {stillComing.length === 0 ? (
            <p className="px-3.5 py-3 font-ui text-small text-text-faint">
              Nothing else on {new Set(items.map((i) => i.orderId)).size === 1 ? "this order" : "these orders"}.
            </p>
          ) : (
            stillComing.map((s, i) => (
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

      <Sheet open={!!retrying} onOpenChange={(next) => (next || pending ? null : setRetrying(null))}>
        <SheetContent>
          <SheetHeader title="Try again" eyebrow={retrying ? label(retrying) : undefined} />
          <SheetBody className="grid gap-3 pt-1">
            <p className="font-ui text-small text-text-muted">It goes back to the Supplier&apos;s list, marked retry, with your note.</p>
            <label htmlFor="retry-note" className="font-ui text-small-strong text-text-strong">
              What should the Supplier do? *
            </label>
            <Textarea
              id="retry-note"
              required
              placeholder={`e.g. ${customerName} is OK with another colour`}
              value={note}
              maxLength={500}
              disabled={pending}
              onChange={(e) => setNote(e.target.value)}
            />
          </SheetBody>
          <SheetFooter className="grid gap-2">
            <Button
              full
              icon="rotate-ccw"
              disabled={pending || !note.trim()}
              onClick={() => retrying && run(() => retryUnsourcedAction(retrying.id, note), `${label(retrying)} is back in the Purchase Queue`)}
            >
              {pending ? "Sending…" : "Send back to Supplier"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!cancelling} onOpenChange={(next) => (next || pending ? null : setCancelling(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {cancelling ? label(cancelling) : ""}?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              Only once {customerName} knows. It comes off their order for good and can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter className="grid gap-2">
            <Button
              full
              variant="danger"
              disabled={pending}
              onClick={() => cancelling && run(() => cancelUnsourcedAction(cancelling.id), `${label(cancelling)} cancelled`)}
            >
              {pending ? "Cancelling…" : "Customer told, cancel item"}
            </Button>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </Screen>
  );
}
