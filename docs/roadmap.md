# Roadmap

**As of:** 2026-12-07
**Related:** [PRD.md](./PRD.md) (what the app is), [ARCHITECTURE_ROADMAP.md](./ARCHITECTURE_ROADMAP.md) (when the architecture changes)

What's being built now, next and later, and why in that order. Dates are
intentions, not promises. When an item ships, it moves to **Done** with
its PR, and the PRD and feature docs say what it does.

## Where things stand

The app has moved past "replace the chat group". The last stretch added
partial purchases, a worked-out Order status, purchase records with
invoices (money out) and per-Combination prices locked in on each order
line (money in). It is turning into the back office for a reseller.

Two things hold the next step back:

- **Production is far behind.** `main` was last released on 2026-09-02
  and is about 240 commits behind `dev`. Migrations 0012 to 0020 have not
  run in production, including 0014 (the Store collapse, which drops
  tables) and 0018 (renamed status values). One huge release is the
  riskiest thing on this page.
- **Nothing reports errors from production.** Sentry is ready in PR #68,
  open since September.

## Now (next 2 weeks): ship what's built

| Item | Why |
|---|---|
| Rehearse the `dev` → `main` release on a Neon branch of production, then release | Nine migrations are waiting, two of them destructive. Rehearse against a copy of real data first. |
| Rebase and merge Sentry (#68) | Real Stores are about to use code production has never run. |
| Customers: index and normalise phone numbers, find duplicates | Search-or-create creates duplicates without it, and duplicates spoil history and Insights. |
| Put the cancel rule in the server | Cancelling a line doesn't check its status, so a Sent line can be cancelled by a direct call. Mark received/packed should move into a service at the same time. |
| Drop the impersonation leftovers | `impersonation_events` and `sessions.impersonated_by` outlived the feature. Keep the audit rows if any exist. |
| Write the remaining feature docs | Orders, Parcels, Purchases, Products and pricing, Customers, Staff, Insights, Platform, Sign-in. |

## Next (weeks 2 to 10): stock and money

### Inventory v1 (weeks 2 to 6)

Sell from stock as well as pre-order. An ADR comes first, alongside the
Inventory feature doc. The direction so far:

- Stock is counted **per Combination**, on rows that exist only for what
  is actually held, each with an auto-generated, editable SKU. No SKU on
  Product.
- Every change in stock is a **movement row** (bought in, sold, adjusted),
  not a number that gets overwritten, so stock can be audited.
- An Order Item either **draws from stock** or goes to the **Purchase
  Queue**. One from stock can start at Received, so no new statuses are
  needed.
- **Over-buying fills stock.** The Purchase Queue can't record more than
  was ordered today; letting it, and putting the extra into stock, is how
  stock naturally builds in a pre-order business.
- Removing an Option from a Product must not orphan stock: block it while
  stock exists for that Option.

### Customer payments and profit (weeks 6 to 10)

- Payments per **Order** (deposit or paid, with a screenshot of the
  KBZPay/WavePay transfer), not per item.
- An unpaid filter on the Purchase Queue, so only funded orders are
  bought.
- **Profit** in Insights: sales (from locked-in line prices) minus
  purchases.
- Settle the currency question first: if the Supplier pays in baht,
  purchase totals need a currency or an exchange rate (PRD §11).

## Later (months 3 to 6): real Stores, and things that run on their own

- **Onboard Stores 2 and 3**, and use them to calibrate the measurements in
  ARCHITECTURE_ROADMAP §5.
- **Who changed what.** Record who received, packed and sent each line,
  not only when. Needed for disputes and before a second Supplier.
- **Background work** (ARCHITECTURE_ROADMAP Stage 2a) on Vercel Schedules
  and Queues: a daily summary for Admins, and push notifications to the
  installed app ("5 new items to buy").
- **Customer order-status link**: a no-login page a Support Agent can send.
  The first page anyone outside a Store can open, so it brings the first
  public route and its own security review.
- **Several Suppliers**, with claiming, if a Store asks for it.

## Horizon (months 6 to 12)

- **Social publishing**: post a Product to the Store's Facebook,
  Instagram or TikTok (ARCHITECTURE_ROADMAP §6). **Check now** whether
  Meta and TikTok will approve an app for a Myanmar-registered business.
  It costs nothing and their review takes weeks.
- **Bulk import** of products and customers.
- **Per-Store settings**: currency, time zone, language.
- **A native app, or not**, decided by the measurements in
  ARCHITECTURE_ROADMAP §5.1, not by default.
- **How Stores pay for the platform.** No doc covers this yet. It decides
  whether billing tables belong in this period.

## Done

| When | What |
|---|---|
| 2026-12-07 | Per-Combination prices and several Source Links per Product (#91) |
| 2026-12-07 | Purchase records with total, platform and invoice photos (#89) |
| 2026-12-07 | Worked-out Order status; item statuses renamed To buy / Sent (#85) |
| 2026-12-06 | Part purchases split the line; sending is per Order (#83, #84) |
| 2026-12-06 | Self-service password reset; platform console invites and revokes; Insights; first-run setup |
| 2026-09 | Store is the tenant; invitations by email; installable app |
