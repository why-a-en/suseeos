"use client";

import { Button } from "@/components/ui/button";
import { CustomerRow } from "@/components/ui/customer-row";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader } from "@/components/ui/sheet";
import type { IconName } from "@/components/icon";
import type { SameCustomer } from "@/services/customers";

/** "Nov 28", or "Nov 28, 2025" when it isn't this year. */
function shortDate(d: Date): string {
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

function history(m: SameCustomer): string {
  if (m.orderCount === 0) return "No orders yet";
  const orders = `${m.orderCount} ${m.orderCount === 1 ? "order" : "orders"}`;
  return m.lastOrderAt ? `${orders} · last ${shortDate(new Date(m.lastOrderAt))}` : orders;
}

/** What the two buttons say. Creating picks the existing Customer or makes
 *  a new one; editing opens the other Customer or saves anyway. */
export type SameCustomerWording = {
  use: { label: string; icon: IconName };
  confirm: { label: string; pendingLabel: string; icon: IconName };
};

export const CREATE_WORDING: SameCustomerWording = {
  use: { label: "Use this one", icon: "check" },
  confirm: { label: "No, create a new customer", pendingLabel: "Creating…", icon: "user-plus" },
};

export const EDIT_WORDING: SameCustomerWording = {
  use: { label: "Open this one", icon: "chevron-right" },
  confirm: { label: "Save anyway", pendingLabel: "Saving…", icon: "check" },
};

/**
 * "Is this the same person?" — shown when creating a Customer, or editing
 * one's name or phone, finds someone else here with the same phone or name
 * (services/customers.ts, findSameCustomers). One person's orders should
 * stay on one record, so Support looks before going ahead. Used by the
 * order wizard's inline create, /customers/new and the Customer edit page.
 */
export function SameCustomerSheet({
  matches,
  onUse,
  onConfirm,
  onClose,
  pending,
  wording = CREATE_WORDING,
}: {
  /** Open while non-empty. */
  matches: SameCustomer[];
  onUse: (match: SameCustomer) => void;
  /** "No, create a new customer" / "Save anyway". */
  onConfirm: () => void;
  onClose: () => void;
  pending?: boolean;
  wording?: SameCustomerWording;
}) {
  return (
    <Sheet open={matches.length > 0} onOpenChange={(open) => (open ? null : onClose())}>
      <SheetContent>
        <SheetHeader title="Is this the same person?" eyebrow="Already in your customers" />
        <SheetBody className="grid gap-4 pt-2 pb-4">
          {matches.map((m) => (
            <div key={m.id} className="-mx-5 grid gap-1.5 border-b border-line-hairline px-5 pb-4 last:border-b-0 last:pb-0">
              <div className="font-mono text-label tracking-label uppercase text-text-faint">
                {m.matchedOn === "phone" ? "Same phone" : "Same name"}
              </div>
              <CustomerRow name={m.name} phone={m.phone} address={m.address} className="-mx-5 border-b-0 py-1.5" />
              <div className="flex items-center justify-between gap-3">
                <span className="font-ui text-small text-text-muted">{history(m)}</span>
                <Button size="sm" variant="secondary" icon={wording.use.icon} disabled={pending} onClick={() => onUse(m)}>
                  {wording.use.label}
                </Button>
              </div>
            </div>
          ))}
        </SheetBody>
        <SheetFooter>
          <Button full variant="ghost" icon={wording.confirm.icon} disabled={pending} onClick={onConfirm}>
            {pending ? wording.confirm.pendingLabel : wording.confirm.label}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
