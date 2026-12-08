"use client";

import { Button } from "@/components/ui/button";
import { CustomerRow } from "@/components/ui/customer-row";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader } from "@/components/ui/sheet";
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

/**
 * "Is this the same person?" — shown when "Create customer" finds someone
 * already here with the same phone or name (services/customers.ts,
 * findSameCustomers). Support either picks the existing Customer, so one
 * person's orders stay on one record, or confirms it's someone new. Used by
 * the order wizard's inline create and by /customers/new.
 */
export function SameCustomerSheet({
  matches,
  onUse,
  onCreateNew,
  onClose,
  pending,
}: {
  /** Open while non-empty. */
  matches: SameCustomer[];
  onUse: (match: SameCustomer) => void;
  onCreateNew: () => void;
  onClose: () => void;
  pending?: boolean;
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
                <Button size="sm" variant="secondary" icon="check" disabled={pending} onClick={() => onUse(m)}>
                  Use this one
                </Button>
              </div>
            </div>
          ))}
        </SheetBody>
        <SheetFooter>
          <Button full variant="ghost" icon="user-plus" disabled={pending} onClick={onCreateNew}>
            {pending ? "Creating…" : "No, create a new customer"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
