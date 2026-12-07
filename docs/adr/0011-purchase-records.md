---
status: accepted
---

# A Purchase records the real checkout, not just a status change

"Mark purchased" moved Order Items to Purchased and stamped
`purchased_at`, and that was the whole record. Nothing said what was paid,
on which platform, under which platform order number, or by whom — and
there was nowhere to keep the invoice. Spend couldn't be reconciled, and a
disputed delivery had no order number to look up on Lazada or TikTok Shop.

## Decision

**A `purchases` table, one row per real checkout.** It holds the day of the
checkout (`purchased_on`, a date — it's often recorded the day after, and a
time would claim a precision nobody entered), the total paid in MMK, the
platform (`lazada`, `tiktok_shop`, `shopee`, `shein`, `other`), the platform's own order
number, and who recorded it. Order Items it bought point at it through
`order_items.purchase_id`.

> **Platform superseded by [ADR-0013](./0013-unsourced-and-buy-sheet.md).**
> The platform is no longer asked for; the column is nullable and kept on
> older Purchases.

**Invoice photos live in their own table, several per Purchase.** A long
invoice is often more than one screenshot, so `purchase_photos` holds them
in order, shaped like `product_images` (the files in R2 under
`{org}/invoice/`). Up to ten per Purchase.

**One Purchase can span several Products.** A real checkout usually does,
so the Purchase Queue's cards are now picked into a basket ("Add to
purchase") and one "Record purchase" step covers all of them. That step
keeps ADR-0009's per-line "how many were bought" and shortfall choice
unchanged, for each picked Product, and adds the checkout's fields. Only
bought rows get `purchase_id`; a split's remainder stays unlinked until a
later Purchase buys it.

**The total is required; invoice photos are not.** Invoices often arrive
after the fact (an email, a later screenshot). A Purchase without any is
flagged "No invoice" on the list, and photos are added or removed later
from the Purchase's own page, which can also correct the other fields. The bought
lines can't be changed there — they've moved on through receiving and
packing.

**Nothing bought, no Purchase.** A confirm that only cancels lines as
can't source has no checkout to describe and records none.

**Purchases is a Home shortcut for Suppliers and Admins** (`/purchases`):
newest first, grouped by day, with spend over the date window. Support
Agents don't buy and can't record or edit Purchases; the Server Actions
check the role, not just the navigation.

## Considered and rejected

- **Total and invoice columns on `order_items`.** A checkout's total
  can't be split across lines honestly (shipping, vouchers), and the same
  invoice would be copied onto every line.
- **One Purchase per Product card.** Simpler to build, but a
  multi-Product checkout would become several Purchases with the total
  divided by hand: the record would be wrong exactly where it matters.
- **Invoice photo required.** The strictest record, but it would block the
  Supplier at the moment of buying whenever the invoice isn't to hand,
  and they would work around it with a placeholder photo.
- **One `invoice_url` column on `purchases`.** The first draft; dropped
  because a single photo can't hold a multi-screenshot invoice.

Rows purchased before this change have `purchase_id = null`; there is no
backfill, since nothing recorded what their checkouts were.
