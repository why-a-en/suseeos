# Purchase Queue

| | |
|---|---|
| **Who** | Supplier (it's their home tab), Admin (a Home shortcut) |
| **Where** | `/purchase-queue`, `/purchase-queue/record` |
| **Decisions** | [ADR-0001](../adr/0001-order-item-lifecycle-and-packing.md) item statuses · [ADR-0009](../adr/0009-partial-purchase-and-order-level-send.md) partial purchases · [ADR-0011](../adr/0011-purchase-records.md) purchase records |
| **Code** | `src/services/purchasing.ts`, `src/app/(dashboard)/purchase-queue/` |
| **Tests** | `tests/purchasing.test.ts` |

## What it's for

Everything customers have ordered that hasn't been bought yet, grouped by
Product across every Order and Customer. If three customers want the same
hoodie, the Supplier sees one card saying "5 needed, 3 orders" instead of
three separate messages to find and add up.

The Supplier picks the cards they bought in one checkout, says how many
of each they actually got, and records what they paid. Bought items move
on to Parcels; anything they couldn't get either waits in the queue or
is given up on.

## How it flows

From picking cards to where each line ends up, with the server's check in
between. **Open the [interactive version](https://claude.ai/artifact/NxFgstBcm2YRUKUD1Hq3v1)**
and tap a step to see the code behind it. Source:
[`purchase-queue.workflow.json`](../diagrams/purchase-queue.workflow.json).

[![Recording a purchase: Supplier's screens, the server's check, and where each line ends up](../diagrams/purchase-queue.workflow.svg)](https://claude.ai/artifact/NxFgstBcm2YRUKUD1Hq3v1)

Where this fits in an item's whole life (To buy → Purchased → Received →
Packed → Sent) is in the **[Order Item lifecycle](https://claude.ai/artifact/UgnkHaCf1jLGvcmqkbAqa1)**.

## Screens

**Purchase Queue** (`/purchase-queue`). One card per Product that has
items still To buy. Each card shows the product photo, its name, every
Source Link to buy it from (tap to open the listing), the total quantity
needed, how many Orders that comes from, and each customer's line with
their Combination (e.g. Black / XL), oldest order first. A line marked
**short** is the leftover of an earlier, partly bought line.

- **Search** by product name.
- **Date** filter on when the item was ordered: All (the default), Today,
  7 days, 30 days, or a custom range.
- **Add to purchase** on a card puts it in the basket. The bar at the
  bottom shows how many units and products are picked. Nothing is saved
  until the record step.

**Record purchase** (`/purchase-queue/record`). Opened from the basket.
For each picked Product: how many were bought, filled in as "all of them"
and shared out to the oldest orders first. The Supplier can lower the
total, or change any single customer's line by hand. If anything is short,
one choice covers the whole checkout: **Keep in queue** or **Can't
source**. Then the checkout itself: total paid, invoice photos, platform
(Lazada, TikTok Shop, Shopee, Shein, Other), the platform's order number,
and the day.

After saving, the Supplier goes back to the queue, and a message offers
a link to the new Purchase.

## Actions

| Action | Who | What happens | Tables changed | Code |
|---|---|---|---|---|
| Record purchase, everything bought | Supplier, Admin | Every picked line moves to Purchased and shows up in Parcels. One Purchase is created for the checkout, with its invoice photos, and the lines are linked to it. | `purchases`, `purchase_photos`, `order_items` | `recordPurchase` |
| Record purchase, some of a line bought | Supplier, Admin | The line splits in two. The original keeps the bought quantity and moves to Purchased. A new line with the rest keeps the same Order, Product, Combination, price and place in the queue. | `order_items` (one updated, one added), `order_item_modifiers` | `recordPurchase` |
| …shortfall set to Keep in queue | Supplier, Admin | The unbought part stays To buy, back on the card, labelled short. | `order_items` | `recordPurchase` |
| …shortfall set to Can't source | Supplier, Admin | The unbought part is cancelled with the reason "Supplier couldn't source it" and appears on `/unsourced`. | `order_items` | `recordPurchase` |
| Nothing bought, Can't source | Supplier, Admin | The picked lines are cancelled as can't source. No Purchase is created, because there was no checkout. | `order_items` | `recordPurchase` |

Editing a Purchase afterwards (adding invoice photos, fixing the total)
belongs to the Purchases feature.

## Rules

- Only items that are **To buy** appear. An Order's items only enter the
  queue once the Order is placed, not while it's a draft.
- Bought can be anywhere from 0 to the quantity the customer asked for.
  It can never be more.
- When anything is bought, the **total paid is required**: in MMK, above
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

## Edge cases and known gaps

- **Two Suppliers at once.** There's no claiming. Whoever saves second
  gets "refresh and try again", and nothing is double-recorded, but the
  second person may already have paid for the items.
- **Buying more than was ordered** can't be recorded. Extra units bought
  for stock leave no trace. This is the natural link to the planned
  inventory feature.
- **Currency is MMK only.** If the Supplier pays in THB, the total has to
  be converted by hand before it's entered.
- **No cost per item.** A Purchase total covers the whole checkout
  (shipping and vouchers included), so the queue can't say what one
  item cost. Profit can only be worked out per period, not per Order.
- **Lines bought before purchase records existed** (ADR-0011) are
  Purchased with no Purchase linked to them.
- **The shortfall choice covers the whole checkout.** You can't keep one
  short line in the queue and give up on another in the same step. Record
  them as two checkouts instead.

## Not part of this feature

- **Viewing and editing past Purchases** → Purchases (`/purchases`).
- **Receiving, packing and sending** what was bought → Parcels.
- **Re-trying or reviewing what couldn't be sourced** → `/unsourced`.
- **Holding back unpaid orders** from the queue → planned (Payments, see
  roadmap).
- **Notifying the Supplier** when new items land → planned.
