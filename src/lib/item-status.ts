import type { OrderItemStatus } from "@/components/ui/badge";

/** An Order Item's stored status (the `order_item_status` enum). */
export type ItemStatus = "to_buy" | "unsourced" | "purchased" | "received" | "packed" | "sent" | "cancelled";

const LABEL: Record<ItemStatus, OrderItemStatus> = {
  to_buy: "To buy",
  unsourced: "Unsourced",
  purchased: "Purchased",
  received: "Received",
  packed: "Packed",
  sent: "Sent",
  cancelled: "Cancelled",
};

/** The stored value as Badge's `status` and every screen print it. One map
 *  rather than capitalising the value at each call site, which stopped
 *  working once a value had an underscore in it. */
export function itemStatusLabel(status: ItemStatus | string): OrderItemStatus {
  return LABEL[status as ItemStatus];
}
