# 🗺️ Roadmap

**As of:** 2026-12-07 · **Related:** [PRD.md](./PRD.md) (what the app is), [ARCHITECTURE_ROADMAP.md](./ARCHITECTURE_ROADMAP.md) (when the architecture changes)

> [!IMPORTANT]
> **The plan in one line:** 🧪 **verify and fix** what's built → 🚀 **v1
> launches Dec 21** as it is → 📜 activity log, 💱 profit, 🧾 invoices as
> the first updates → 📦 **stock**, 💳 **payments and COD**, staff KPIs →
> 🏪 **new Stores**.

Dates are intentions, not promises. When something ships it moves to
[✅ Done](#-done) with its PR, and the PRD and feature docs say what it does.

**Status:** 🟡 now · ⚪ next · 🔵 later · 🔭 horizon · ✅ done

## 📅 Timeline

```mermaid
gantt
    dateFormat YYYY-MM-DD
    axisFormat %b %d
    tickInterval 2week
    todayMarker off

    section 🧪 Launch
    Test flows + launch fixes     :active, verify, 2026-12-07, 2w
    🚀 v1 launch                  :milestone, crit, launch, 2026-12-21, 0d

    section 🔁 First updates
    📜 Activity log               :log, 2026-12-21, 3w
    💱 Exchange rate + profit     :profit, 2027-01-04, 2w
    🧾 Printed invoices           :inv, 2027-01-11, 2w

    section 📦 Stock and money
    📦 Inventory                  :stock, 2027-01-25, 6w
    💳 Payments and COD           :pay, 2027-02-22, 5w
    📊 Support Agent KPIs         :kpi, 2027-03-22, 4w

    section 🏪 New Stores
    🏪 Onboard Stores 2 and 3     :stores, 2027-04-19, 10w
```

### What unlocks what

```mermaid
%%{init: {"flowchart": {"htmlLabels": false}}}%%
flowchart LR
    V["🧪 Test + fixes"] --> G(["🚀 v1"])
    G --> L["📜 Activity log"]
    G --> R["💱 Profit"]
    G --> I["🧾 Invoices"]
    G --> S["📦 Inventory"]
    S --> P["💳 Payments + COD"]
    L --> K["📊 Agent KPIs"]
    P --> K
    P --> N(["🏪 New Stores"])
    K --> N
```

Refused COD parcels go back into stock, which is why 📦 comes before 💳.


## 🧪 Phase 0 · Test, fix, launch

`Dec 7 → Dec 20` · `2 weeks` · 🚀 **launch Dec 21** · 🟡 **now**

> [!IMPORTANT]
> **Goal:** launch the owner's shop on the app as it is today. Nothing real
> is in production yet, so this is the last chance to wipe data freely.
> Payments, invoices and profit stay off the app for now, as they are today.

### ✅ Check every flow

The services have about 180 tests against a real database. What's
missing is the screens themselves, and a few rules that live outside
the services.

| Flow | Who | Automated tests | Check on phones |
|---|---|---|---|
| 🔐 Sign-in, invitations, password reset | Everyone | ✅ invitations, invitee, password-reset | ☐ |
| 🛍️ Products, Modifiers, Combination prices | Support Agent | ✅ products | ☐ |
| 🧾 Order wizard, drafts, cancel | Support Agent | ✅ orders · status and role checks in #98 | ☐ |
| 🛒 Purchase Queue, buy sheet, part purchases | Supplier | ✅ purchasing | ☐ |
| ⚠️ Can't source → Unsourced → Support decides | Supplier, Support Agent | ✅ sourcing (ADR-0013) | ☐ |
| 🧮 Purchases: correct, invoice photos | Supplier | ✅ purchasing | ☐ |
| 📦 Parcels: receive, pack, send | Support Agent | ✅ parcels · receive and pack moved into services in #98 | ☐ |
| 👥 Customers | Support Agent | ✅ customers | ☐ |
| 🧑‍💼 Staff: invite, roles, suspend | Admin | ✅ staff | ☐ |
| 📈 Insights | Admin | ❌ none | ☐ |
| 🛠️ Platform console | Platform Admin | ✅ platform | ☐ |
| 🔒 One Store can't see another's data | — | ✅ tenant-isolation | — |
| 📲 Install as an app | Everyone | ✅ platform detection only | ☐ Android, iOS |

Walk every role on staging on Android Chrome and iOS Safari. File each
bug as a GitHub issue (`needs-triage`); fix the ones that would stop a
real shop day.

### 🔧 Fix before launch

| | Fix | Why it can't wait | PR |
|---|---|---|---|
| 💱 | **Purchase totals in THB** | The record form and Purchases list say MMK, but the Supplier pays in baht. Relabel to THB so real purchases are right from day one; the exchange-rate update later converts them. | #97 |
| 👥 | **"Is this the same Customer?"** | Creating a Customer whose **name or phone** matches an existing one shows the match first: *use this one* or *no, create new*. Phone matches come first, since a phone almost always means the same person. Phone numbers are compared in one format (`09…` and `+959…` alike). | #99 |
| 🛡️ | **Server checks on cancel, receive and pack** | Cancelling doesn't check the item's status or the person's role, so a Sent item can be cancelled by a hand-crafted request. Receive and pack write directly from the screen. Move all three into services, with tests. Unsourced items are cancelled only from Support's inbox. | #98 |
| 🚨 | **Sentry (#68)** | Without it, a crash is only known if a staff member mentions it. | #68 |
| 🧪 | **One end-to-end test of the core loop** | Place an Order → buy (part of it, the rest Unsourced) → Support decides → receive → pack → send, run on every PR, so a later change can't quietly break the shop's day. | #100 |

### 🚀 Launch day (Dec 21)

- [ ] Run the waiting migrations (0012 to 0021) on a Neon copy of production first; 0014 drops tables, 0018 renames statuses and 0021 adds Unsourced
- [ ] Wipe the test data, release `dev` → `main`
- [ ] Check the `app_user` grants and row-level security in production
- [ ] Create the platform admin and the Store with the scripts
- [ ] Send one test invitation: production sends from `support@suseeos.com` by default, so that domain must be verified in Resend
- [ ] Invite the staff

> [!WARNING]
> **After launch there's no more wiping.** Every migration runs against
> real data, so each one gets a dry run on a Neon copy of production first.


## 🔁 Phase 1 · First updates

`Dec 21 → Jan 24` · `5 weeks` · ⚪ **next**

> [!TIP]
> **Goal:** add what the shop needs while it's running, starting with the
> log, since every day without it is history the KPIs will never have.

| | Update | When | What it delivers |
|---|---|---|---|
| 📜 | **Activity log** | Dec 21 → Jan 10 | An append-only record of who did what, when: Orders, items, Purchases, Customers, Products, staff. Saved in the same transaction as each change. Shown first as a **history on each Order**. |
| 💱 | **Exchange rate + profit** | Jan 4 → Jan 17 | Each Purchase records its currency (THB, including everything entered since launch) and the rate, so its MMK cost is fixed. **Profit** in Insights: sales minus purchases, per period and per Product. |
| 🧾 | **Printed invoices** | Jan 11 → Jan 24 | A sheet for the parcel: Customer, Order Number, items with Combination, quantity and price, total. **No payment status.** Print from the Order or Parcels, or save as PDF to send in chat. |
| 📝 | **Feature docs** | through January | One per flow, written from the Phase 0 testing: Orders, Parcels, Purchases, Products, Customers, Staff, Insights, Platform, Sign-in. |

> [!NOTE]
> **The weeks before the log ships** still record *when* each item was
> received, packed and sent, just not *by whom*.

> [!WARNING]
> **Profit counts sales, not cash.** It uses the prices locked in on each
> order line. A COD parcel the customer refuses still counts as sold
> until Payments and COD ship and record what was actually collected.


## 📦 Phase 2 · Stock, payments and staff KPIs

`Jan 25 → Apr 18` · `12 weeks` · 🔵 **later**

> [!TIP]
> **Goal:** sell from stock as well as pre-order, know who has paid
> (including cash on delivery), and see how each person on the team is
> doing.

### 📦 Inventory

`Jan 25 → Mar 7`

- Stock counted **per Combination**, on rows only for what's actually
  held, each with an auto-generated, editable **SKU**. No SKU on Product.
- Every change is a **movement** (bought in, sold, adjusted, **returned**,
  with who and why), never a number overwritten.
- An Order Item either **draws from stock** or goes to the **Purchase
  Queue**. One from stock starts at Received, so there are no new statuses.
- **Over-buying fills stock:** the Purchase Queue can record more than
  was ordered.
- Removing an Option is blocked while stock exists for it.
- Stock value in Insights, at cost.

### 💳 Payments and COD

`Feb 22 → Mar 28`

Why it's not in v1: **cash on delivery** turns "has this Order been
paid?" into a process with a courier in the middle.

| Way the customer pays | What the app has to track |
|---|---|
| 📲 **Prepaid** (KBZPay, WavePay) | The transfer: amount, day, screenshot |
| 🪙 **Deposit, rest on delivery** | The deposit now, the balance collected by the courier |
| 🚚 **Full COD** | The amount the courier should collect |

For COD the app also needs:

- **Which courier** has each parcel, and how much they should collect.
- **Courier settlements:** the courier hands over the cash for several
  parcels at once, minus their fee. Match the money to the parcels.
- **Refused or returned parcels:** nothing collected, and the items go
  back into **stock**. This is why Inventory comes first.
- An **unpaid filter** on the Purchase Queue, so the Supplier can avoid
  buying for orders that aren't paid for yet.
- **Profit on cash collected**, replacing v1's sales-based figure.

> [!CAUTION]
> **A lifecycle question to settle in this phase's ADR:** an item is Sent
> the moment it leaves. COD needs to know what happened next: delivered
> and paid, or refused and returned. ADR-0001 rejected a separate
> "Shipped" status; COD is the first real reason to revisit that.

### 📊 Support Agent KPIs

`Mar 22 → Apr 18`

Built on the activity log, in Insights, per person and per period:

| KPI | From |
|---|---|
| 🧾 Orders logged, and their sales value | Orders placed |
| 📦 Items packed, Orders sent | Item and Order events |
| ⏱️ Received → Packed, Packed → Sent | Time between events |
| ❌ Cancellations by reason and by person | Cancel events |
| 🚚 COD parcels refused, by who logged the Order | COD outcomes |
| 🛒 Supplier: items bought, spend, how often short | Purchase events |

> [!WARNING]
> Agree with the staff what counts as good **before** showing rankings.


## 🏪 Phase 3 · New Stores

`Apr 19 → Jun 27` · `months 5–7` · 🔵 **later**

> [!TIP]
> **Goal:** a second and third reseller running on the app.

- 🏪 **Onboard Stores 2 and 3** by invitation; use them to calibrate
  ARCHITECTURE_ROADMAP §5.
- ⚙️ **Per-Store settings:** currency, time zone, language.
- 💰 **How Stores pay for the platform.** No doc covers this yet; decide
  before Store 2.
- 🔔 **Notifications** to the installed app, and a daily summary for
  Admins (ARCHITECTURE_ROADMAP Stage 2a).
- 🔗 **Customer order-status link:** a no-login page to send customers.
  The first public page, so it gets its own security review.


## 🔭 Horizon · months 7–12

- 📣 **Social publishing** to Facebook, Instagram, TikTok
  (ARCHITECTURE_ROADMAP §6). Check **now** whether Meta and TikTok will
  approve an app for a Myanmar business: their review takes weeks.
- 🛒 **Several Suppliers with claiming**, using the activity log.
- 📥 **Bulk import** of products and customers.
- 📱 **A native app, or not**, decided by ARCHITECTURE_ROADMAP §5.1.


## ❓ Open decisions

> [!CAUTION]
> These block the work next to them. Decide before it starts.

| Decision | Blocks | Options |
|---|---|---|
| What to call the Customer's printed invoice | 🧾 Invoices | "Invoice" already means the marketplace's photo on a Purchase (CONTEXT.md) |
| Where the THB → MMK rate comes from | 💱 Profit | Typed per Purchase, or one rate per day set by the Admin |
| Which couriers do COD, and how they settle | 💳 Payments and COD | Per courier: their fee, how often they hand over cash, and in what form (list, app, slip) |
| Does an item get a "delivered / returned" outcome after Sent | 💳 Payments and COD | A new status, or a COD outcome on the Order. Revisits ADR-0001 |
| Whether new Stores pay from the start | 🏪 New Stores | Free pilot, or billing from Store 2 |

## ✅ Done

| When | What |
|---|---|
| 2026-12-07 | Per-Combination prices and several Source Links per Product (#91) |
| 2026-12-07 | Purchase records with total, platform and invoice photos (#89) |
| 2026-12-07 | Worked-out Order status; item statuses renamed To buy / Sent (#85) |
| 2026-12-06 | Part purchases split the line; sending is per Order (#83, #84) |
| 2026-12-06 | Self-service password reset; platform console invites and revokes; Insights; first-run setup |
| 2026-09 | Store is the tenant; invitations by email; installable app |
