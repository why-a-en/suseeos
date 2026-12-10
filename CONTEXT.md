# SuSeeOS

An internal tool for a Myanmar-based cross-border resale business: Support
Agents log customer requests against a Product catalog; Suppliers buy the
Products from Lazada/TikTok Shop; Support Agents pack and ship the
purchased items to the real Customer once they arrive.

## Language

**Store**: The tenant — one shopfront, fully isolated from every other
Store's data by row-level security (ADR-0005). Its catalog, Customers,
Orders and staff all belong to exactly one Store. Provisioned by a Platform
Admin, who invites its first Admin; there is no self-serve signup. Called
"Organization" earlier in this project's history (ADR-0002), and the
database column is still `organization_id` for that reason — the two are the
same thing. A person who works at more than one Store has one login and
switches between them (Settings); reads and writes always follow the active
Store.
_Avoid_: Organization, Vendor, tenant, account, business, branch, outlet,
shop. Location is fine in conversation.

**Invitation**: A pending grant of Store membership, sent to an email
address by an Admin (or, for the first Admin, a Platform Admin). Accepting
it creates the membership — and, if the email is new to the platform, the
account. The inviter never sets the invitee's name or password; those are
the person's own, set when they accept.
_Avoid_: Invite request, join request.

**Admin**: The staff role that runs a Store from the inside — manages its
catalog and staff, edits its details, reads its reports, and invites team
members. Access is a *superset* of the other two roles, so an Admin who also
logs Orders needs one account rather than two. Role is per Store: the same
person can be Admin at one Store and Support Agent at another.
_Avoid_: Owner (considered and dropped), superadmin, manager. Not to be
confused with **Platform Admin** below.

**Platform Admin**: Us, operating the service. Creates Stores, invites their
first Admins, and can read across every Store from the `/platform` console.
Marked by `users.role = "platform_admin"`, which only a script run with
direct database credentials can grant (ADR-0007) — no in-app action grants
it, and no tenant Admin has any of it.
_Avoid_: Superadmin, root, staff.

**Support Agent**: The staff role that talks to real Customers,
maintains the Product catalog, logs Orders on their behalf, and packs and
ships Order Items once they're Received. Called "Customer Service"
earlier in this project's history; renamed so the stored role value, the
UI label and this glossary finally agree on one name.
_Avoid_: Customer Service, CS, CS agent, "agent" on its own.

**Supplier**: The staff role that buys Products from Lazada/TikTok Shop
against a Customer's Order Item, using the Purchase Queue. One person can be
a Supplier for several Stores (one login, one membership per Store).
_Avoid_: Buyer, purchaser.

**Customer**: A real, searchable person who places Orders — a first-class
entity (name, phone, address), not free text on the Order. Address is
required: it's what lets a Completed item actually get shipped to them.
_Avoid_: Client, account.

**Product**: A catalog entry for something being resold — created once by a
Support Agent, referenced by many Order Items. Carries its own Images, its
Source Links, a base price, and the subset of each attached Modifier's
Options that apply to it. Either **Simple** (one price, nothing to pick on an
order) or **With modifiers**.
_Avoid_: Item, listing (that's the Lazada/TikTok Shop side — see Source Link).

**Combination**: One Option from each of a Product's Modifiers (Black / XL).
Sells at the Product's base price unless it has its own price, and can be
switched off when it doesn't exist (White only comes in M). See
[ADR-0012](./docs/adr/0012-combination-pricing.md).
_Avoid_: Variant (reserved for stocked inventory, if that ever needs it), SKU.

**Source Link**: A listing a Supplier can buy a Product from. A Product can
have several — including two on the same shop — each with an optional note
(usually the seller's name) that tells them apart.
_Avoid_: Source URL (the old single field).

**Modifier**: A Store-wide, reusable attribute type (e.g. "Color",
"Size") with a global list of Options. Attached to whichever Products use
it; new Modifiers/Options can be created inline while creating a Product.
_Avoid_: Variant, attribute, option set.

**Modifier Option**: One value within a Modifier (e.g. "Black" within
"Color"). A Product picks the subset of a Modifier's Options that actually
apply to it — not every Product using "Color" comes in every color.
_Avoid_: Variant, value.

**Tag**: A Store-wide label for grouping the catalog (e.g. "Skincare",
"Korean"). A Product carries any number of them; the Products list filters
by one at a time. Matched by name ignoring case, so typing "skincare" on a
product reuses "Skincare" rather than starting a second Tag. Tags only
group — unlike a Modifier, nothing is picked from them on an Order.
_Avoid_: Category (a Product isn't limited to one), label, collection.

**Order**: A Customer's request, logged by a Support Agent — a header
(who, when) holding one or more Order Items. Its **Order Status** is
derived from its items, never stored (see below). Identified by its Order Number (e.g. "#u2cj3c") — random,
not sequential, so it can't be used to guess how many orders a Store has
ever placed; never the database id, which nobody says aloud.
_Avoid_: Purchase, transaction, cart.

**Order Item**: One line of an Order — a Product + a Modifier Option
combination + quantity. Carries its own status independently of every
other Item in the same Order — the Supplier's Purchase Queue batches
Items by Product across many different Orders and Customers at once, not
by whole Order, so status can't live at the Order level.
_Avoid_: Line item, order line.

### Order Status

The whole Order's state, derived from its Order Items (ADR-0010). A
different vocabulary from Order Item Status on purpose, so the two never
read alike.

**Draft**: Not placed yet.
**Pending**: Placed, and at least one item is still in progress (To buy,
Purchased, Received or Packed) — even if others were already Sent. Shown
with progress, e.g. "1 of 3 sent".
**Completed**: Nothing in progress, and at least one item was Sent; any
others were Cancelled. A partly-fulfilled Order is still Completed — the
Order page shows which items were cancelled.
**Cancelled**: Every item was Cancelled.

**Cancel order**: cancels every item still in progress on one Order;
Sent items are left alone.
_Avoid_: Partial (considered and dropped), Placed as a status.

### Order Item Status

Cancelled is reachable from any stage before Sent — the business needs a way to
record "this isn't happening" no matter how far along an Item got, rather
than forcing it through irrelevant stages first. Drawn in the
[Order Item lifecycle](https://claude.ai/artifact/UgnkHaCf1jLGvcmqkbAqa1).

**To buy**: Logged, not yet purchased. Was "Pending" — renamed so it can't
be mistaken for the Order's Pending (ADR-0010).
**Unsourced**: The Supplier couldn't buy it and handed it to Support, with
a reason. Support talks to the customer, then sends it back To buy (Try
again, with a note marked *retry*) or Cancels it. Still open: the Order
stays Pending (ADR-0013).
**Purchased**: Supplier bought it on Lazada/TikTok Shop.
**Received**: Physically arrived with the Support Agent — the signal that
unlocks packing. Purchased alone isn't enough. Deliberately no separate
"Shipped" stage for the in-transit window: it wouldn't unlock any new
capability, so it's not worth the extra manual step.
**Packed**: The Support Agent has boxed it, ready to send.
**Sent**: Went out to the real Customer. Was "Completed" (ADR-0010).
**Cancelled**: Reachable from any stage above except Sent.

### Purchase Queue

The Supplier's dedicated view: To buy Order Items grouped by Product,
across every Order and Customer, so the Supplier can batch-purchase
everyone's request for the same Product in one pass. Each Product opens in
a **buy sheet** (photos, every Source Link, Save photo, Copy name), where
the Supplier marks how many of each Combination they bought. A line bought
in part is split when the Purchase is recorded, and its **Shortfall** (the
unbought rest) stays in the queue marked "short" (ADR-0009, ADR-0013).
**Draft purchase**: what one Supplier has marked bought but not recorded
yet, kept on their device. Recording it creates one Purchase (ADR-0014). On
screen it has no name, only "bought".
_Avoid_: Cart, basket.
**Can't source**: the Supplier handing the Order Items they pick to
Support as Unsourced, with a reason. It no longer cancels anything by itself.
_Avoid_: Pending orders, buyer view.

### Purchase

One real checkout, wherever it was bought, recorded by a Supplier or Admin:
the day, the total paid, the shop's order number, who bought
it, and the invoice photos (several, attachable later). Can span several Products;
the Order Items it bought point at it (ADR-0011). Listed under Purchases.
_Avoid_: Purchase order, PO, transaction, receipt (the photo is the
**invoice**).

### Packing Queue

Support Agent's dedicated view of Order Items in Purchased / Received /
Packed status — what's arrived and needs packing — kept separate from the
full Order log. Labelled **Parcels** in the app (`/parcels`).
Packed items can be narrowed to **Ready to send** — every open (not
Cancelled or Sent) Order Item on the same Order is Packed — or
**Waiting**, with a hint naming what the Order still waits on. Derived from
the items, never stored (ADR-0009). Sending is per Order: **Send order**
when it's ready; **Send what's here** (the rest ships later) or **Cancel the
rest** when it's waiting.
_Avoid_: Purchased orders view (fine in conversation). "Parcels" is the
screen's label; Packing Queue is the concept.
