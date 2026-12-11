# PRD: SuSeeOS, order and product coordination

**Status:** v3, describes the app as it is on `dev`
**Owner:** Yan Min Thwin
**Last updated:** 2026-12-07

What the app is, who it's for, and what it deliberately doesn't do. What
each screen does in detail lives in the [feature docs](./features/); why
each decision was made lives in the [ADRs](./adr/); what comes next is in
the [roadmap](./roadmap.md).

> **Section numbers are cited from code comments** ("PRD §6.3"). Keep
> them stable: add a new section at the end of its group rather than
> renumbering.

---

## 1. Background

The business model the app was built for:

1. A product sale post goes out on social media (Facebook, Instagram…).
2. Interested customers message in, send reference images, then clarify
   modifiers (colour, size…) and quantity in chat.
3. A **Supplier** finds and buys that exact item on Lazada or TikTok
   Shop, usually by searching with the customer's image.
4. Support Agents used to post each order into a shared chat group with
   the Supplier: a screenshot, the product, modifiers, quantity.
5. The Supplier scrolled that group, read every message, and tracked in
   their head what still needed buying.
6. Once bought and delivered to the Support Agent, the item had to be
   **packed and sent to the real customer**, a step the chat didn't track
   at all.

### Problems with that process

- **No structure.** Orders were chat messages, not records.
- **No product catalog.** The same product was described differently by
  each Support Agent, or retyped every time.
- **Wasted Supplier effort.** The listing a Support Agent had already
  found was lost once it was screenshotted, so the Supplier searched again.
- **No aggregation.** Three customers wanting the same product were
  discovered by luck while scrolling, so it was bought three times or
  missed.
- **No status.** Nobody could see what had been bought, arrived, packed
  or sent.
- **Not searchable.** "What did customer X order yesterday" meant
  scrolling chat history.

## 2. Goal

Replace the chat-group-as-database with a phone-first tool where:

- **Support Agents** keep a **product catalog**, log each **customer's
  order** against it, and **pack and send** items once they arrive.
- The **Supplier** gets an always-current **Purchase Queue** grouped by
  product: everyone who wants the same item, in one glance, bought in one
  pass, with what was paid recorded as they go.
- The **Admin** (usually the owner) sees how the shop is doing and runs
  its staff.

## 3. Scope decisions

| Decision | Choice |
|---|---|
| Tenant | **The Store.** Each shopfront's catalog, Customers, Orders and staff are isolated from every other Store's by row-level security ([ADR-0005](./adr/0005-store-as-sole-tenant.md)). One person can work at several Stores with one login. |
| Onboarding | **Curated, not self-serve.** A Platform Admin (us) creates a Store and invites its first Admin; that Admin invites their own staff by email ([ADR-0005](./adr/0005-store-as-sole-tenant.md), [ADR-0006](./adr/0006-transactional-email.md)). Nobody sets anyone else's password. |
| Roles | **Three Store roles** (Admin, Support Agent, Supplier), each with its own default screen, plus the **Platform Admin** who operates the service ([ADR-0007](./adr/0007-platform-admin-role.md)). Not a granular permission system. |
| Order Item lifecycle | **To buy → Purchased → Received → Packed → Sent**, with **Cancelled** reachable before Sent ([ADR-0001](./adr/0001-order-item-lifecycle-and-packing.md), renamed in [ADR-0010](./adr/0010-order-status.md)). See the [lifecycle diagram](https://claude.ai/artifact/UgnkHaCf1jLGvcmqkbAqa1). |
| Order structure | An Order holds **one or more Order Items**, each with its **own** status. Every item references a catalog Product. The Order's own status is **worked out from its items**, never stored ([ADR-0010](./adr/0010-order-status.md)). |
| Part purchases | A line bought in part **splits**: the bought part moves on, the rest stays To buy ([ADR-0009](./adr/0009-partial-purchase-and-order-level-send.md)). |
| Sending | **Per Order, not per item.** A customer receives a parcel; an Order is ready to send when everything still in progress is Packed ([ADR-0009](./adr/0009-partial-purchase-and-order-level-send.md)). |
| Purchases | **Each real checkout is recorded**: total paid in MMK, day, platform, its order number and invoice photos ([ADR-0011](./adr/0011-purchase-records.md)). |
| Modifiers and pricing | **Structured, Store-wide Modifiers** (Colour, Size); each Product picks the Options it offers. A Product has a base price; individual Combinations can have their own price or be marked not sold ([ADR-0012](./adr/0012-combination-pricing.md)). |
| Customer | **A real, searchable record** (name, phone, address), not free text on each order. |
| Payment from customers | **Not built yet.** No deposit or paid/unpaid tracking; it stays off-platform until **Payments and COD** ship, after v1 ([roadmap](./roadmap.md)). Cash on delivery through a courier is part of it. |
| Supplier concurrency | **One Supplier at a time** in practice. No claiming; a second person saving the same lines is told to refresh. |
| Customer-facing access | **None.** Customers stay in chat. They are not users of the app. |

## 4. Users and roles

| Role | Who | Lands on | Can do |
|---|---|---|---|
| **Admin** | The Store's own administrator, usually the owner, who also works day to day | Insights | Everything the other two roles can, plus: invite and manage staff, read Insights. A **superset**, so one person never needs two accounts. |
| **Support Agent** | Staff handling customer chats, the catalog and packing | Orders | Create and edit Products, Customers and Orders; work Parcels (Received → Packed → Sent); cancel items. |
| **Supplier** | Staff who buys from the marketplaces | Purchase Queue ("To Purchase") | Record purchases from the Purchase Queue; see and correct past Purchases; view products and customers. |
| **Platform Admin** | Us, operating the service | `/platform` | Create Stores, invite their first Admin, manage invitations and members across Stores. Granted only by a script with direct database access. |

Each role's bottom bar has its own work tab, **Home** and **Settings**.
Home's menu is the way to the screens that aren't tabs (Customers,
Products, Parcels, Purchases, Unsourced…), under a dial of that role's own
numbers: the week's buying for Admins and Suppliers, their own orders
against their best day for Support Agents.

Hiding a button is not access control. Admin-only and Supplier-only
actions check the role on the server, not just in the navigation.

## 5. Core concepts

Every concept below belongs to exactly one **Store**. Terms are defined
in [CONTEXT.md](../CONTEXT.md); the tables are in
[DATA_MODEL.md](./DATA_MODEL.md) and the [data model diagram](https://claude.ai/artifact/9cVENX52iRapxDbY1U562Y).

### 5.1 Product

| Field | Notes |
|---|---|
| Name, description | Name required |
| Images | Zero or more, ordered; the first is the thumbnail |
| Source Links | Any number of listings to buy it from, each with an optional note ("DenimCo Official"). The single highest-leverage field: with a link, the Supplier skips searching. |
| Modifiers | Which Store Modifiers apply, and which of their Options this Product offers |
| Price (MMK) | Optional base price; Combinations can override it or be marked not sold |
| Status | Active or Archived. Archived products drop out of the order wizard; past orders are untouched. Reversible. |

### 5.2 Modifier and Modifier Option

A **Modifier** (Colour, Size) is a reusable attribute shared across the
Store's catalog, with a list of **Options** (Black, White, Red). A
Product offers only the subset of Options that apply to it. Modifiers are
picked from the Store's list or created once and reused by name.

A **Combination** is one Option from each of a Product's Modifiers
(Black / XL). Only exceptions are stored: a Combination with its own
price, or one that isn't sold.

### 5.3 Customer

Name, phone and address (address is needed to send anything). Searched
or created inline while logging an Order. Admins and Support Agents can
edit and delete Customers.

One person is one Customer. Before creating one, the app checks for an
existing Customer with the **same phone** (formatting and the +95 prefix
ignored) or the **same name** (case and spacing ignored). If it finds
any, it asks "Is this the same person?" and shows each match with its
order history, phone matches first. Support then either uses the existing
Customer or creates a new one. This keeps one person's orders together
on one record.

Editing asks the same question when a new name or phone matches another
Customer (never the one being edited, and not for an address change).
Support can open the other Customer instead, or save anyway.

### 5.4 Order

One request from a Customer, logged by a Support Agent.

| Field | Notes |
|---|---|
| Order Number | 6 random characters ("#u2cj3c") said to customers instead of the database id. Random so it doesn't reveal how many orders the Store has. |
| Customer | Required |
| Screenshot, notes | Optional |
| Draft / placed | An Order is a Draft until "Place order"; its items only reach the Purchase Queue once placed |
| Status | Worked out from its items: Draft, Pending, Completed or Cancelled |

### 5.5 Order Item

One line: a Product, its Combination, a quantity, and the **unit price**
at the time it was ordered (so repricing never rewrites past orders).
Each line has its own status and a timestamp per stage, a cancellation
reason when cancelled, and a link to the Purchase that bought it.

### 5.6 User and membership

One login per person (name, email, password). Membership in a Store, and
the role there, is separate: the same person can be an Admin at one Store
and a Supplier at another, and switches Store in Settings.

### 5.7 Purchase

One real checkout on a marketplace: day, total paid in MMK, platform
(Lazada, TikTok Shop, Shopee, Shein, Other), the platform's order
number, who recorded it, and up to 10 invoice photos. One Purchase can
cover several Products; the Order Items it bought point at it.

## 6. Features

Each has (or will have) its own [feature doc](./features/) with every
action and the tables it changes.

### 6.1 Products (Support Agent, Admin)
Create and edit products with images uploaded straight to storage, any
number of Source Links, Modifiers and per-Combination prices. Archive and
restore. List and search by name and status.

### 6.2 Orders (Support Agent, Admin)
A step-by-step order wizard: pick or create the Customer, add items
(with product photos, Combination and quantity), review, place. The Order
log filters by status, date and customer and defaults to Today. Cancel a
single item, or the whole Order.

### 6.3 Purchase Queue (Supplier, Admin)
To-buy items grouped by Product across every Order, each card showing
the product, its Source Links, the total needed and each customer's line.
Pick cards into one checkout, say how many of each were actually bought,
and record what was paid. See
[features/purchase-queue.md](./features/purchase-queue.md).

### 6.4 Parcels (Support Agent, Admin)
Items that are Purchased, Received or Packed, filterable by stage,
customer and date. Mark items Received and Packed one by one; send per
Order once it's ready, send what's here, or cancel the rest. Packed items
show whether their Order is ready or still waiting on something.

### 6.5 Sign-in and accounts
Email and password. Joining a Store is by email invitation only; the
invitee sets their own name and password. Forgotten passwords are reset
by email link. Timestamps show in each role's own time zone (Supplier in
Thailand time, Support Agent in Myanmar time), presentation only.

### 6.6 Purchases (Supplier, Admin)
Every recorded checkout, newest first, grouped by day with spend over the
chosen dates. A Purchase can be corrected later and its invoice photos
added or removed; the lines it bought can't be changed there.

### 6.7 Customers
List, search, view a Customer's orders, edit and delete.

### 6.8 Staff (Admin)
Invite staff by email with a role, change roles, suspend and remove
members, and reset a member's password (a temporary one is emailed to
them and must be changed on next sign-in). Pending invitations can be
resent or revoked.

### 6.9 Insights (Admin)
Orders, sales, customers and cancelled items over a chosen period, the
pipeline of items by stage, and the most-ordered products.

### 6.10 Platform console (Platform Admin)
Create a Store and invite its first Admin in one step; manage Stores,
members and invitations across the platform; delete an empty Store.

The one surface with a web layout as well as the phone one: on a tablet or
computer it has a sidebar, tables with pages of 20, and a side panel for
details. Home lists the Stores that need attention with the fix beside each
(restore a suspended Store, resend an invitation).

### 6.11 Install as an app
The app installs to the home screen on Android and iOS, with its own icon
and a launch splash, so it opens like an installed app rather than a page.

## 7. User flows

### 7.1 A Support Agent logs an order
1. A customer in chat asks for something "in black, size M, two of them,
   and this other thing in red".
2. The Support Agent searches for the Customer, or creates them.
3. For each thing wanted: find the Product (creating it, with its
   Modifiers, if it's new), pick the Combination and quantity.
4. Attach the chat screenshot or a note, review, and place the order.
5. Every item appears on the Purchase Queue at once, grouped with
   everyone else's request for the same Product. No chat message needed.

### 7.2 The Supplier clears the Purchase Queue
1. Open the Purchase Queue: every product with something to buy, grouped,
   with the total needed.
2. Tap a Source Link to go straight to the listing.
3. Buy, then mark how many you bought.
4. When done buying, open Record purchase and enter the total paid, day and
   invoice photos.
5. Save. Bought lines move to Parcels; anything short stays
   on the queue.

### 7.3 A Support Agent packs and sends
1. When a parcel arrives from the marketplace, mark its items Received on
   Parcels.
2. Pack them and mark them Packed.
3. When every item still in progress on the Order is Packed, send the
   Order. If something is still missing, either wait, send what's here,
   or cancel the rest.

## 8. Non-functional requirements

- **Phone first, and it should feel installed.** Designed at 375px, used
  mostly on mid-range Android phones. Every press gives feedback on touch;
  every nested screen has a back button (see `CLAUDE.md`).
- **Robust on real phone networks.** Chrome on Android, Safari on iOS,
  Samsung Internet, on variable Myanmar and Thailand mobile connections.
- **Fast entry.** Logging an order should be at least as fast as typing
  a chat message.
- **Images are first-class.** Product photos, order screenshots and
  invoice photos upload straight to storage.
- **Small scale.** A handful of staff per Store, low write volume. No
  need to engineer for throughput (see
  [ARCHITECTURE_ROADMAP.md §2](./ARCHITECTURE_ROADMAP.md)).

## 9. Ideas beyond the current scope

What is actually planned, and in what order, is in the
[roadmap](./roadmap.md). This list is the longer backlog of ideas.

1. ~~Marketplace URL capture as a habit.~~ Built as Source Links; what
   remains is habit, not software.
2. **Rolling demand totals** for the Supplier ("12 to buy across the
   last 3 days"), beyond the date filter.
3. **Customer payments.** Deposit and paid status per Order, so only
   funded orders are bought, including **cash on delivery** through a courier (settlements, refused parcels). After v1.
4. **Several Suppliers with claiming**, so two people never buy the same
   item.
5. **Customer-facing order status**: a no-login link a Support Agent can
   send. On the roadmap.
6. **One-off order items** without a catalog Product.
7. ~~Basic reporting.~~ Built as Insights; profit (sales minus purchases)
   is next.
8. **Notifications**: tell the Supplier when new items land. On the
   roadmap.
9. **Chat and social integration**: draft an order from a forwarded
   message; publish a Product to the Store's social accounts
   (ARCHITECTURE_ROADMAP §6).
10. ~~In-app account management.~~ Built: invitations, staff management,
    the platform console.
11. **A separate "Shipped" (in transit) status**, only if people start
    asking "is it shipped yet".
12. **Inventory**: sell from stock as well as pre-order. On the roadmap,
    after the first updates that follow v1.
13. **Printed invoices** for the parcel: items, prices and total. A first update after v1.
14. **Activity log and staff KPIs**: who did what and when, then
    per-person measures for Support Agents and Suppliers. Logging right after v1,
    KPIs after.

## 10. Success measures

- The Supplier clears the day's buying from one grouped screen, not a
  chat group or a flat list.
- An item logged by a Support Agent is on the Purchase Queue at once.
- A Support Agent can tell at a glance what has arrived and needs
  packing, and which Orders are ready to send.
- Fewer duplicate purchases and missed orders.
- Every purchase can be reconciled: what was paid, where, and for which
  lines.

## 11. Open questions

1. ~~Does the Supplier pay in THB?~~ **Yes.** Purchase totals are stored
   as MMK today, so Purchases gain a currency and an exchange rate before
   profit is shown. Until then the purchase screens are labelled THB (roadmap, launch fixes).
2. ~~Which Stores are live in production?~~ **None yet.** Production
   holds test data; it is wiped at the v1 launch on 2026-12-21, when the owner's shop goes live.
3. **What the Customer's printed invoice is called**, since "invoice"
   already names the marketplace's photo on a Purchase.
4. **Where the THB→MMK rate comes from**: typed per Purchase, or one rate
   per day set by the Admin.
