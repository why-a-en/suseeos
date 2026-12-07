---
status: accepted
---

# Combinations can be priced; only the exceptions are stored

A Product had one `price`, but the same hoodie in XL often costs more, and
some Combinations don't exist at all (White only comes in M and XL). The
product form also typed a brand-new store-wide Modifier every time, which
failed the `(organization_id, name)` unique index the second time anyone
typed "Colour".

## Decision

**A Product is Simple or With modifiers.** Simple has one price and nothing
to pick on an order. With modifiers attaches store Modifiers (picked from
the store's list, or created once and reused by name) and offers a Prices
screen for its Combinations.

**`products.price` stays, as the base price.** `product_combinations` holds
only exceptions — a Combination's own price, or `is_sold = false` — keyed by
`option_key`, the Combination's Option ids sorted and comma-joined
(`combinationKey()` in `src/lib/combinations.ts` is the only builder). A
Combination with no row sells at the base price.

Storing exceptions rather than one row per Combination means:

- every existing product is correct with no backfill;
- attaching a new Option later (a new colour) needs no repricing step — its
  Combinations sell at the base price until someone says otherwise;
- "same price for all" is the common case and costs zero rows.

**Order Items snapshot their price** in `order_items.unit_price`, resolved
by `saveOrder` from the Combination. Repricing a Product no longer rewrites
past orders, order totals or Insights. Migration 0019 backfilled existing
lines from the product price they were being read at.

**Source Links replace `source_url`.** `product_source_links` holds any
number per Product, each with an optional `note` — two listings on the same
shop are normal (two sellers), and the note ("DenimCo Official") is what
tells them apart. Migration 0019 copied each existing `source_url` across.

## Considered

- **One row per Combination (variants).** The usual e-commerce model, and
  where stock will eventually be counted. Rejected for now: it needs every
  Combination materialised and kept in step whenever Options change, for a
  business that mostly pre-orders. When inventory lands, a stocked
  Combination can get its own row (SKU, on-hand count) alongside these.
- **Per-Option price add-ons** (XL +2,000). Can't express a price that only
  one Combination has, and stock would still need Combination rows later.

## Consequences

- "Variant" stays out of the vocabulary; the UI and code say Combination.
- The order wizard hides nothing but refuses a not-sold Combination, and
  `saveOrder` rejects one too (the product may change while a draft waits).
