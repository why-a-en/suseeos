---
status: accepted
supersedes: ADR-0011's platform field; ADR-0009's "can't source cancels the shortfall"
---

# Buying one product at a time, and handing what can't be bought to Support

The Purchase Queue was a list of cards to tick into a basket. But a
Supplier buys **one product at a time**: they open the seller's listing, or
save the product photo and image-search for it in their shopping app. The
cards showed at most a link to tap, with no way to save the photo, see every
seller, or copy the name to search. And when a product couldn't be bought,
"Can't source" cancelled it on the spot. The customer was never asked
whether another colour, another seller or a higher price would do, and
Support only found out afterwards from `/unsourced`, a read-only log.

The Purchase record also asked which platform the checkout was on. Most of
the time the Supplier didn't know: they buy wherever the item turns up (a
Facebook page, a TikTok shop, a link a friend sent).

## Decision

**A buy sheet per product.** Tapping a row in the queue opens a sheet
(`?buy=<productId>`, so the phone's back gesture closes it) with everything
needed to buy that one product:

- every photo, swipeable and zoomable
- **Open link**, or **N links** when there are several, which shows every
  Source Link with its note and which ones were already opened on this visit
- **Save photo**, through the share sheet where there is one, so it lands
  in Photos for image search
- **Copy name**
- what to pick (`Black ×3 · Cream ×1`) and who it's for

**Add to purchase, next** puts it in the basket and moves to the next
product. The basket and the Record purchase step (ADR-0011) are unchanged.

> **Superseded by [ADR-0014](./0014-draft-purchase.md).** The buy sheet now
> asks how many were bought.

**Source Links are kept, as many as the product has; platform guessing is
not.** A link is shown by its note, or else its host (`linkHost`). We no
longer map hosts to a "Lazada"/"TikTok" brand.

**`purchases.platform` is no longer asked for.** The column stays (nullable
now) so older Purchases keep their value; new Purchases leave it empty. A
Purchase is titled by its order number when there is one.

**Can't source hands the item to Support instead of cancelling it.** A new
Order Item status, **Unsourced**, sits between To buy and Purchased. The
Supplier picks a reason (sold out everywhere / can't find it anywhere /
price went up too much / something else) and can add a note. Every To buy
line of that product moves to Unsourced, recording who and when. Anything
left short at the record step, if the Supplier chose Can't source, goes the
same way with the reason "Couldn't get enough".

**Support decides, after talking to the customer.** `/unsourced` becomes
Support's inbox. **Need to follow up** lists customers, longest waiting
first: one row each, however many items, so it's one call. The customer's
page has their phone, everything they can't get and what's still coming,
then two choices on each item:

- **Try again** puts it back To buy, with a required note the Supplier
  sees on the line, marked *retry*. The usual case: the customer will take
  Black instead, or a new link has been added to the product.
- **Cancel item** is final, and only once the customer has been told. It
  is cancelled with the existing can't-source reason, so it keeps its
  place on the order and in history.

Support and Admins decide; a Supplier can read the inbox but not decide.
Home shows Support and Admins a **Need to follow up** list (the three
oldest items) and a count on the Unsourced button. A Supplier sees neither.

**Unsourced keeps the Order open.** It counts as an open status for the
Order (Pending), for Parcels (the order is waiting on it) and for Insights'
pipeline.

**A mistaken hand-over can be undone, briefly.** The person who handed it
over can undo it within two minutes, from inside the buy sheet. After that,
Support has it.

## Considered and rejected

- **Cancel straight away (the old behaviour).** Fast, but it took the
  customer's decision away from the person who talks to them, and a sold-out
  colour lost the whole sale.
- **A "Supplier note" on To buy, with no new status.** The item would stay
  in the Supplier's queue while waiting on the customer, so it would be
  looked at again and again, and nothing would show Support it needed them.
- **Platform guessed from the link host.** Wrong as soon as a link is a
  shortened URL, a social post or a reseller, and the Supplier then has to
  correct a field they never cared about.
- **A per-link "bought here" record.** Not needed to buy, and nobody would
  keep it accurate.
- **Proxying any image URL for Save photo.** `/api/photo` only serves
  images from the Store's own R2 folder, so it can't be used as an open
  proxy.

## Consequences

- New columns on `order_items`: `unsourced_reason`, `unsourced_note`,
  `unsourced_at`, `unsourced_by_id`, `retry_note`, `retried_at` (migration
  `0021_unsourced`). The reason and note are kept after a retry, so the
  history still says why it was handed over.
- Can't-source cancels made before this change show in the inbox's
  **Closed** tab with no reason.
