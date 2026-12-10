---
status: accepted
---

# Partial purchases split the Order Item; sending is decided per Order

A listing often has less stock than the queue asks for: ten earbuds
wanted, six available. Two things broke on that.

1. **"Mark purchased" could only claim whole lines.** The Purchase Queue
   card let a Supplier uncheck a customer's line but not say "this ×5 line
   got 1". Marking it purchased claimed 5; leaving it claimed 0. Either
   way the record was wrong.
2. **Nobody could see an Order was waiting.** Received → Packed →
   Completed is per Order Item (ADR-0001), and Parcels lists items one by
   one. An Order whose phone case is packed but whose earbuds are still
   Pending showed the case alone under "Packed", with nothing saying it
   can't go out yet, and no way to decide between waiting, sending what's
   there, or giving up on the rest.

## Decision

**A. "Mark purchased" asks how many were bought, and a part-bought line
splits.** The card's button opens a confirm step
(`/purchase-queue/[productId]`): one total, pre-filled to everything and
allocated oldest order first, adjustable per line. For a line bought in
part, the original row keeps the bought quantity and moves to Purchased
(its id unchanged), and a new row with the rest — same Order, Product,
Modifier Options and `created_at` — stays Pending, with `split_from_id`
pointing back so the queue can label it "short". The Supplier chooses what
happens to the shortfall: **keep in queue** (default — listings restock)
or **can't source** (cancelled with `CANT_SOURCE_REASON`, lands on
`/unsourced`).

> **Can't source superseded by [ADR-0013](./0013-unsourced-and-buy-sheet.md).**
> The shortfall is no longer cancelled: it goes to Support as Unsourced
> (reason "Couldn't get enough"), and Support tries again or cancels it.

> **Confirm step superseded by [ADR-0014](./0014-draft-purchase.md).** How
> many were bought is entered per Combination in the buy sheet, and the
> shortfall always stays in the queue.

**B. Whether an Order can be sent is derived, not stored.** An Order is
**ready to send** when every one of its Order Items that isn't Cancelled or
Completed is Packed; otherwise it is **waiting**. Parcels' Packed stage
gets a Ready / Waiting filter and a per-row hint naming what the Order is
still waiting on. Sending moves from "complete this item" to Order-level
actions on the parcel page: **Send order** when ready; **Send what's here**
(complete the packed items now; the rest ship later as their own parcel)
or **Cancel the rest** (`CANCEL_REST_REASON`) when waiting.

## Considered and rejected

- **`purchased_quantity` / `received_quantity` columns instead of
  splitting.** Keeps one row per line, but every later stage then has to
  handle "3 of 5 received, 2 of those packed", and ADR-0001's one row, one
  status stops holding. Splitting keeps every existing stage action
  unchanged.
- **Grouping the Parcels list by Order.** Shows the waiting state inline,
  but makes Parcels a different list shape from the Order log whose
  toolbar it deliberately shares (search, date, stage). A filter plus a
  row hint answers the same questions; the Order-level actions live one
  tap away on the parcel page.
- **An Order-level status column.** Would have to be kept in sync with its
  items on every transition, by every writer. Deriving it from the items
  can't drift.
