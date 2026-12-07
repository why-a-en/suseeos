# Roadmap

**As of:** 2026-12-07
**Related:** [PRD.md](./PRD.md) (what the app is), [ARCHITECTURE_ROADMAP.md](./ARCHITECTURE_ROADMAP.md) (when the architecture changes)

What's being built, in what order, and why. Weeks are counted from
2026-12-07 and are intentions, not promises. When an item ships it moves
to **Done** with its PR, and the PRD and feature docs say what it does.

## The plan in one line

**v1** (the owner's own shop goes live) → **stock control** → **new
Stores**. v1 is today's app plus customer payments, profit and printed
invoices, with an activity log recording from day one.

## Where things stand

- **Nobody uses production yet.** `main` holds test data only. At v1 the
  data is wiped and the owner's shop starts for real, so the 240 commits
  and 9 migrations waiting on `dev` carry no data risk. They ship as one
  release at launch.
- **What's built:** catalog with per-Combination prices, orders, the
  Purchase Queue with part purchases, purchase records with invoice
  photos, Parcels with per-Order sending, staff invitations, Insights, the
  platform console, an installable app.
- **What's missing for real use:** who pays what, what the shop earns,
  a paper to put in the parcel, and a record of who did what.

## v1: the owner's shop goes live (weeks 0 to 8)

Launch when everything below is done: wipe the data, release `dev` →
`main`, create the Store and invite the staff.

### Customer payments (weeks 0 to 3)

- A payment belongs to an **Order**, not an item: amount, method
  (KBZPay, WavePay, cash…), day, and a screenshot of the transfer. Several
  payments per Order, so a deposit then the rest works.
- Each Order shows **paid, still owed, or overpaid**, from its lines'
  locked-in prices minus what's been paid.
- An **unpaid filter** on the Purchase Queue and Orders, so the Supplier
  can buy only what's funded.
- Needs: an ADR, a Payments feature doc, a migration.

### Purchases in baht, and profit (weeks 2 to 4)

The Supplier pays in **Thai baht**, but purchase totals are stored as
MMK. Before profit means anything:

- A Purchase records its **currency** (THB) and the **exchange rate**
  used, so its cost in MMK is fixed when it's recorded and never moves
  with later rates.
- **Profit** in Insights: sales (locked-in line prices, MMK) minus
  purchases (converted to MMK), per period and per Product.
- Decide in the ADR: where the rate comes from (typed in per Purchase, or
  one rate per day set by the Admin).

### Printed invoices (weeks 3 to 5)

A sheet that goes in the parcel: the Customer, the Order Number and day,
each item with its Combination, quantity and price, and the total. **No
payment status** on it, so it doesn't depend on payments.

- Printed from the Order or from Parcels when sending; laid out for A5 or
  a phone's share sheet (save as PDF, send in chat).
- Name it first. "Invoice" already means the **marketplace's invoice
  photo** on a Purchase (CONTEXT.md). Pick a separate word for the one the
  Customer gets, and record it in CONTEXT.md before building.

### Activity log (weeks 4 to 7)

One append-only record of who did what, when: the base for Support Agent
KPIs, for disputes ("who marked this sent?") and for a second Supplier
later.

- Written by the services, **in the same transaction** as the change it
  records, so the log can't miss an action or record one that failed.
- Covers: Order placed and cancelled; item received, packed, sent and
  cancelled (with reason); Purchase recorded and corrected; payment
  recorded; Customer and Product created or edited; staff invited,
  changed and removed.
- Each entry: Store, who, what, which record, when, and the details
  needed to read it later (the old and new status, an amount).
- Never edited or deleted from the app. Scoped by row-level security like
  every other tenant table.
- Shows up first as a **history on each Order** (who did what to it),
  which also proves the log is right before KPIs are built on it.

### Before launch (alongside, weeks 0 to 8)

| Item | Why |
|---|---|
| Rebase and merge Sentry (#68) | Real use starts at v1; errors must reach us, not stay on a phone. |
| Put the cancel rule in the server | A Sent line can be cancelled by a direct call, and nothing checks the role. Move mark received/packed into a service too, which the activity log needs anyway. |
| Customers: index and normalise phone numbers, warn on duplicates | Duplicates split a Customer's history and skew KPIs and Insights. |
| Drop the impersonation leftovers | `impersonation_events` and `sessions.impersonated_by` outlived the feature; the activity log replaces the need. |
| Write the remaining feature docs | Orders, Parcels, Purchases, Products and pricing, Customers, Staff, Insights, Platform, Sign-in, plus Payments, Invoices and Activity log as they're built. |
| Launch checklist | Wipe data, release, check `app_user` grants and RLS, create the Store, invite staff. |

## After v1: stock and staff KPIs (weeks 8 to 16)

### Inventory v1 (weeks 8 to 13)

Sell from stock as well as pre-order. ADR and feature doc first.

- Stock counted **per Combination**, on rows that exist only for what is
  actually held, each with an auto-generated, editable SKU. No SKU on
  Product.
- Every change is a **movement row** (bought in, sold, adjusted, with
  who and why), not a number that's overwritten, so stock can be audited.
- An Order Item either **draws from stock** or goes to the **Purchase
  Queue**. One from stock can start at Received, so no new statuses.
- **Over-buying fills stock**: let the Purchase Queue record more than was
  ordered and put the extra into stock.
- Removing an Option from a Product is blocked while stock exists for it.
- Stock value in Insights, at what it cost.

### Support Agent KPIs (weeks 12 to 16)

Built on the activity log, in Insights, per person and per period:

- Orders logged, and their sales value.
- Items packed and Orders sent.
- **Speed:** from Received to Packed, and from all-Packed to Sent.
- Cancellations by reason, and by who cancelled.
- The same for Suppliers comes almost free: items bought, spend, how
  often lines end up short.

Decide with the staff what counts as good before showing rankings.

## Then: new Stores (months 4 to 6)

- **Onboard Stores 2 and 3** by invitation, and use them to calibrate the
  measurements in ARCHITECTURE_ROADMAP §5.
- **Per-Store settings**: currency, time zone, language. Needed as soon
  as a Store isn't in Myanmar paying in baht.
- **How Stores pay for the platform.** No doc covers it yet; decide
  before Store 2 if they're to pay from the start.
- **Notifications** to the installed app ("5 new items to buy"), and a
  daily summary for Admins, on Vercel Schedules and Queues
  (ARCHITECTURE_ROADMAP Stage 2a).
- **Customer order-status link**: a no-login page a Support Agent can
  send. The first public page, so it brings its own security review.

## Horizon (months 6 to 12)

- **Social publishing**: post a Product to the Store's Facebook,
  Instagram or TikTok (ARCHITECTURE_ROADMAP §6). Check now whether Meta and
  TikTok will approve an app for a Myanmar-registered business; their
  review takes weeks and costs nothing to start.
- **Several Suppliers with claiming**, using the activity log.
- **Bulk import** of products and customers.
- **A native app, or not**, decided by the measurements in
  ARCHITECTURE_ROADMAP §5.1.

## Open decisions

1. The word for the Customer's printed invoice (see Printed invoices).
2. Where the THB→MMK rate comes from: per Purchase or per day.
3. Whether new Stores pay from the start, and how.

## Done

| When | What |
|---|---|
| 2026-12-07 | Per-Combination prices and several Source Links per Product (#91) |
| 2026-12-07 | Purchase records with total, platform and invoice photos (#89) |
| 2026-12-07 | Worked-out Order status; item statuses renamed To buy / Sent (#85) |
| 2026-12-06 | Part purchases split the line; sending is per Order (#83, #84) |
| 2026-12-06 | Self-service password reset; platform console invites and revokes; Insights; first-run setup |
| 2026-09 | Store is the tenant; invitations by email; installable app |
