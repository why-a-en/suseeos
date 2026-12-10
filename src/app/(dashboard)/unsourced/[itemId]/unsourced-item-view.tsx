import Link from "next/link";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { Thumb } from "@/components/ui/thumb";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/icon";
import { itemStatusLabel } from "@/lib/item-status";
import { UNSOURCED_REASON_LABEL } from "@/lib/unsourced";
import type { OrderSibling, UnsourcedItem } from "../query";

const PRESS = "transition-[scale,background-color] duration-fast ease-standard";

/**
 * One decided item, read-only: what the Supplier said, whose it was, and the
 * rest of the Order (docs/adr/0013-unsourced-and-buy-sheet.md).
 */
export function UnsourcedItemView({
  item,
  siblings,
  handedOverLabel,
}: {
  item: UnsourcedItem;
  siblings: OrderSibling[];
  handedOverLabel: string | null;
}) {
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
    </Screen>
  );
}
