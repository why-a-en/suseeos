---
status: accepted
---

# Orders get a derived status; two item statuses are renamed

ADR-0001 moved status off the Order and onto the Order Item, and left the
Order with only Draft/Placed. That made the Order log unable to answer the
question it's most often asked: which orders are still open, which are
done, and which never happened.

## Decision

**An Order's status is derived from its items, never stored:**

| Status | Rule |
|---|---|
| Draft | `placed_at` is null |
| Pending | placed, and at least one item is To buy, Purchased, Received or Packed |
| Completed | nothing in progress, and at least one item Sent (others Cancelled) |
| Cancelled | every item Cancelled |

`src/lib/order-status.ts` holds the rules; `src/services/order-status.ts`
holds the same rules as SQL so the Order log filters and pages by status
in the database. `tests/order-status.test.ts` checks the two agree.

**Two item statuses are renamed, stored value included:** `pending` →
`to_buy` and `completed` → `sent` (migration 0018, `ALTER TYPE … RENAME
VALUE`, plus `completed_at` → `sent_at`). Order and item statuses must
not read alike — an item "Pending" (not bought) and an Order "Pending"
(in progress) are different facts, and the same word for both would make
every screen that shows them together ambiguous. Renaming the stored
value too, not just the label, keeps code, UI and glossary on one word,
as the Customer Service → Support Agent rename did.

**"Cancel order"** on the Order page cancels every item still in progress
(`CANCEL_ORDER_REASON`), leaving Sent items alone — a shortcut for
cancelling each by hand, no new state.

## Considered and rejected

- **A stored `orders.status` column.** Every item transition, by every
  writer, would have to update it too; deriving it can't drift.
- **A "Partial" status** for an Order that was partly sent and partly
  cancelled. Dropped: the Order is finished either way, and the Order page
  already shows which items were cancelled. Such an Order is Completed.
- **A status for "some sent, the rest still coming".** It stays Pending,
  with "1 of 3 sent" alongside, rather than a fifth status.
