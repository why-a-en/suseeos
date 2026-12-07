# Purchase Queue

| | |
|---|---|
| **Who** | Supplier (it's their home tab), Admin (a Home shortcut) |
| **Where** | `/purchase-queue` (buy sheet: `?buy=<productId>`), `/purchase-queue/record`; Support's side: `/unsourced` |
| **Decisions** | [ADR-0001](../adr/0001-order-item-lifecycle-and-packing.md) item statuses · [ADR-0009](../adr/0009-partial-purchase-and-order-level-send.md) partial purchases · [ADR-0011](../adr/0011-purchase-records.md) purchase records · [ADR-0013](../adr/0013-unsourced-and-buy-sheet.md) buy sheet and Unsourced |
| **Code** | `src/services/purchasing.ts`, `src/services/sourcing.ts`, `src/app/(dashboard)/purchase-queue/`, `src/app/(dashboard)/unsourced/` |
| **Tests** | `tests/purchasing.test.ts`, `tests/sourcing.test.ts` |

## What it's for

Everything customers have ordered that hasn't been bought yet, grouped by
Product across every Order and Customer. If three customers want the same
hoodie, the Supplier sees one card saying "5 needed, 3 orders" instead of
three separate messages to find and add up.

The Supplier buys **one product at a time**: open it, open the seller's
link or save the photo to image-search in their shopping app, then add it
to the purchase and move on to the next. Once they've checked out, they
record what they got and what they paid. Bought items move on to Parcels.
Anything they can't buy goes to **Support as Unsourced**, and Support
decides with the customer whether to try again or cancel it.

## How it flows

From picking cards to where each line ends up, with the server's check in
between. **Open the [interactive version](https://claude.ai/artifact/NxFgstBcm2YRUKUD1Hq3v1)**
and tap a step to see the code behind it. (The diagram predates
ADR-0013: its Can't source branch still ends in Cancelled rather than
Unsourced.) Source:
[`purchase-queue.workflow.json`](../diagrams/purchase-queue.workflow.json).

[![Recording a purchase: Supplier's screens, the server's check, and where each line ends up](../diagrams/purchase-queue.workflow.svg)](https://claude.ai/artifact/NxFgstBcm2YRUKUD1Hq3v1)

Where this fits in an item's whole life (To buy → Purchased → Received →
Packed → Sent) is in the **[Order Item lifecycle](https://claude.ai/artifact/UgnkHaCf1jLGvcmqkbAqa1)**.

## Screens

**Purchase Queue** (`/purchase-queue`). One compact row per Product that
has items still To buy: photo, name, what to pick (`Black ×3 · Cream ×1`),
and the total. Tags show **in purchase** (already in the basket),
**retry** (Support sent it back) and **N short** (leftover of a partly
bought line).

- **Search** by product name.
- **Date** filter on when the item was ordered: All (the default), Today,
  7 days, 30 days, or a custom range.
- The bar at the bottom shows how many units and products are in the
  purchase, with **Record purchase**. Nothing is saved until that step.

**Buy sheet** (tap a row; `?buy=<productId>`, so back closes it).
Everything to buy that one product:

- every photo, swipeable; tap to zoom
- **Open link** (one Source Link) or **N links** (a list of every seller,
  with its note and an *Opened* mark for links already tried), each with a
  copy button. A product with no links says **No link**.
- **Save photo**: the share sheet on a phone (save to Photos), a download
  elsewhere
- **Copy name**, to paste into a shopping app's search
- **Pick these**: the totals per Combination; **For**: each customer's
  line, with Support's note on a *retry* line

Its buttons: **Add to purchase, next** (moves to the next product not yet
picked), **Skip** / **Close**, **Remove** if it's already in, and **Can't
source**. Can't source asks why (Sold out everywhere, Can't find it
anywhere, Price went up too much, Something else) plus an optional note,
then **Send N to Support**. The next product opens with the hand-over and
an **Undo** at the top.

**Record purchase** (`/purchase-queue/record`). Opened from the basket.
For each picked Product: how many were bought, filled in as "all of them"
and shared out to the oldest orders first. The Supplier can lower the
total, or change any single customer's line by hand. If anything is short,
one choice covers the whole checkout: **Keep in queue** or **Can't
source** (hand the rest to Support). Then the checkout itself: total
paid, invoice photos, the shop's order number, and the day. The platform
isn't asked for any more (ADR-0013).

**Unsourced** (`/unsourced`, Support's inbox; Home shortcut for every role).
**Needs decision** lists items oldest first with the Supplier's reason and
note; **Closed** lists what was decided. The item page
(`/unsourced/<itemId>`) shows the product, the Supplier's reason, note, who
and when, the customer with a tap-to-call phone, the order, and the rest of
the order. Support and Admins get **Try again** (an optional note for the
Supplier) and **Cancel item · customer told** (confirmed first). Home shows
Support and Admins "N items need a decision".

After saving, the Supplier goes back to the queue, and a message offers
a link to the new Purchase.

## Actions

| Action | Who | What happens | Tables changed | Code |
|---|---|---|---|---|
| Record purchase, everything bought | Supplier, Admin | Every picked line moves to Purchased and shows up in Parcels. One Purchase is created for the checkout, with its invoice photos, and the lines are linked to it. | `purchases`, `purchase_photos`, `order_items` | `recordPurchase` |
| Record purchase, some of a line bought | Supplier, Admin | The line splits in two. The original keeps the bought quantity and moves to Purchased. A new line with the rest keeps the same Order, Product, Combination, price and place in the queue. | `order_items` (one updated, one added), `order_item_modifiers` | `recordPurchase` |
| …shortfall set to Keep in queue | Supplier, Admin | The unbought part stays To buy, back on the card, labelled short. | `order_items` | `recordPurchase` |
| …shortfall set to Can't source | Supplier, Admin | The unbought part goes to Unsourced with the reason "Couldn't get enough" and appears in Support's inbox. | `order_items` | `recordPurchase` |
| Nothing bought, Can't source | Supplier, Admin | The picked lines go to Unsourced the same way. No Purchase is created, because there was no checkout. | `order_items` | `recordPurchase` |
| Can't source (buy sheet) | Supplier, Admin | Every To buy line of the product moves to Unsourced with the reason, note, who and when. All or nothing. | `order_items` | `markUnsourced` |
| Undo a hand-over | Whoever handed it over, within 2 minutes | Back to To buy; the reason and note are cleared. | `order_items` | `undoUnsourced` |
| Try again | Support, Admin | Unsourced → To buy, with an optional note shown on the line as *retry*. The original reason is kept. | `order_items` | `retryUnsourced` |
| Cancel item | Support, Admin | Unsourced → Cancelled, with the can't-source reason. Final. | `order_items` | `cancelUnsourced` |

Editing a Purchase afterwards (adding invoice photos, fixing the total)
belongs to the Purchases feature.

## Rules

- Only items that are **To buy** appear. An Order's items only enter the
  queue once the Order is placed, not while it's a draft.
- Bought can be anywhere from 0 to the quantity the customer asked for.
  It can never be more.
- When anything is bought, the **total paid is required**: in THB, above
  zero. Invoice photos are optional (up to 10) and can be added later.
  The day can't be in the future (one day of slack, because the Supplier's
  calendar in Bangkok can be ahead of the server's).
- One checkout makes **one Purchase**, even when it covers several
  Products. Only the lines actually bought are linked to it. A short
  line's leftover stays unlinked until a later Purchase buys it.
- **All or nothing.** If any picked line has changed since the screen
  loaded (someone else recorded it, or the button was pressed twice),
  nothing is saved and the Supplier is asked to refresh.
- A split line's leftover keeps the price the customer was quoted. It
  isn't a new sale.
- Only a Supplier or an Admin can record a purchase. The server checks the
  role, it doesn't just hide the button. A Support Agent opening the record
  step is sent to Home.
- Everything is limited to the active Store. One Store's lines can never be
  bought or seen from another.
- **Unsourced keeps the Order open** (Pending), and Parcels waits on it
  like any item not yet received.
- Only Support and Admins decide on Unsourced items. A Supplier can read
  the inbox, so they can see what happened to what they handed over.
- **Save photo** fetches the image directly; if the browser blocks that,
  it goes through `/api/photo`, which only serves images from the Store's
  own storage folder.

## Edge cases and known gaps

- **Two Suppliers at once.** There's no claiming. Whoever saves second
  gets "refresh and try again", and nothing is double-recorded, but the
  second person may already have paid for the items.
- **Buying more than was ordered** can't be recorded. Extra units bought
  for stock leave no trace. This is the natural link to the planned
  inventory feature.
- **Totals are in THB, with no exchange rate yet.** The Supplier pays in
  baht, so the screens say THB. Profit needs the MMK cost, which waits for
  the exchange-rate update on the [roadmap](../roadmap.md).
- **No cost per item.** A Purchase total covers the whole checkout
  (shipping and vouchers included), so the queue can't say what one
  item cost. Profit can only be worked out per period, not per Order.
- **Lines bought before purchase records existed** (ADR-0011) are
  Purchased with no Purchase linked to them.
- **Can't source in the buy sheet covers the whole product.** To hand over
  one customer's colour but keep buying another, add it to the purchase and
  choose Can't source for the short part at the record step.
- **The shortfall choice covers the whole checkout.** You can't keep one
  short line in the queue and give up on another in the same step. Record
  them as two checkouts instead.

## Not part of this feature

- **Viewing and editing past Purchases** → Purchases (`/purchases`).
- **Receiving, packing and sending** what was bought → Parcels.
- **Holding back unpaid orders** from the queue → planned (Payments, see
  roadmap).
- **Notifying the Supplier** when new items land → planned.
