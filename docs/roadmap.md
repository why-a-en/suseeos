# 🗺️ Roadmap

**As of:** 2026-12-07 · **Related:** [PRD.md](./PRD.md) (what the app is), [ARCHITECTURE_ROADMAP.md](./ARCHITECTURE_ROADMAP.md) (when the architecture changes)

> [!IMPORTANT]
> **The plan in one line:** 🧪 **verify** what's built → 🚀 **v1**, the
> owner's shop goes live with payments, profit and invoices → 📦 **stock**
> and staff KPIs → 🏪 **new Stores**.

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

    section 🧪 Verify
    Test every current flow       :active, verify, 2026-12-07, 2w

    section 🚀 v1
    💳 Customer payments          :pay, 2026-12-21, 3w
    💱 Purchases in THB + profit  :profit, 2027-01-04, 2w
    🧾 Printed invoices           :inv, 2027-01-11, 2w
    📜 Activity log               :log, 2027-01-18, 3w
    🛠️ Launch prep                :prep, 2026-12-21, 8w
    🚀 v1 launch                  :milestone, crit, launch, 2027-02-15, 0d

    section 📦 After v1
    📦 Inventory                  :stock, 2027-02-15, 6w
    📊 Support Agent KPIs         :kpi, 2027-03-15, 4w

    section 🏪 New Stores
    🏪 Onboard Stores 2 and 3     :stores, 2027-04-12, 11w
```

### What unlocks what

```mermaid
%%{init: {"flowchart": {"htmlLabels": false}}}%%
flowchart LR
    V["🧪 Verify flows"] --> P["💳 Payments"]
    V --> I["🧾 Invoices"]
    V --> L["📜 Activity log"]
    P --> R["💱 Profit in THB"]
    P --> G(["🚀 v1"])
    R --> G
    I --> G
    L --> G
    G --> S["📦 Inventory"]
    L --> K["📊 Agent KPIs"]
    G --> K
    S --> N(["🏪 New Stores"])
    K --> N
```


## 🧪 Phase 0 · Verify what's built

`Dec 7 → Dec 20` · `2 weeks` · 🟡 **now**

> [!IMPORTANT]
> **Goal:** every flow that exists today works end to end, on real phones,
> for every role, before anything new is built on top of it.

The services have about 155 tests against a real database. What's
missing is the screens themselves, and a few rules that live outside
the services.

| Flow | Who | Automated tests | Check on phones |
|---|---|---|---|
| 🔐 Sign-in, invitations, password reset | Everyone | ✅ invitations, invitee, password-reset | ☐ |
| 🛍️ Products, Modifiers, Combination prices | Support Agent | ✅ products | ☐ |
| 🧾 Order wizard, drafts, cancel | Support Agent | ⚠️ cancelling doesn't check status or role | ☐ |
| 🛒 Purchase Queue, part purchases | Supplier | ✅ purchasing | ☐ |
| 🧮 Purchases: correct, invoice photos | Supplier | ✅ purchasing | ☐ |
| 📦 Parcels: receive, pack, send | Support Agent | ⚠️ receive and pack skip the services, untested | ☐ |
| 👥 Customers | Support Agent | ✅ customers | ☐ |
| 🧑‍💼 Staff: invite, roles, suspend | Admin | ✅ staff | ☐ |
| 📈 Insights | Admin | ❌ none | ☐ |
| 🛠️ Platform console | Platform Admin | ✅ platform | ☐ |
| 🔒 One Store can't see another's data | — | ✅ tenant-isolation | — |
| 📲 Install as an app | Everyone | ✅ platform detection only | ☐ Android, iOS |

**How:**

1. **Write each flow's feature doc while testing it.** Its Actions table
   is the checklist, so docs and tests finish together.
2. **Walk every role on staging** on Android Chrome and iOS Safari, with
   fresh test data.
3. **Fill the gaps:** put the cancel rule in the service, move receive and
   pack into a service, add tests for both and for Insights.
4. **File every bug** as a GitHub issue (`needs-triage`), fix the ones
   that block real use.
5. **Add a few end-to-end smoke tests** (Playwright) for the core loop:
   place an Order → buy it → receive → pack → send.

**Done when:**

- [ ] Every row above checked on both phones
- [ ] Feature docs written for every flow
- [ ] No open bug that blocks a real shop day
- [ ] The core-loop smoke test runs on every PR


## 🚀 Phase 1 · v1: the owner's shop goes live

`Dec 21 → Feb 15` · `8 weeks` · ⚪ **next**

> [!IMPORTANT]
> **Goal:** run the owner's real shop on the app: every Order paid for,
> every parcel with its invoice, profit visible, and a record of who did
> what from day one.

| | Work | When | What it delivers |
|---|---|---|---|
| 💳 | **Customer payments** | Dec 21 → Jan 10 | Payments per **Order** (amount, KBZPay / WavePay / cash, day, transfer screenshot); several per Order, so deposits work. Paid / owed / overpaid on every Order. An **unpaid filter** on the Purchase Queue. |
| 💱 | **Purchases in THB + profit** | Jan 4 → Jan 17 | The Supplier pays in **baht**: each Purchase records its currency and the rate used, so its MMK cost is fixed. **Profit** in Insights: sales minus purchases, per period and per Product. |
| 🧾 | **Printed invoices** | Jan 11 → Jan 24 | A sheet for the parcel: Customer, Order Number, items with Combination, quantity and price, total. **No payment status.** Print from the Order or Parcels, or save as PDF to send in chat. |
| 📜 | **Activity log** | Jan 18 → Feb 7 | An append-only record of who did what, when: Orders, items, Purchases, payments, Customers, Products, staff. Saved in the same transaction as each change. Shown first as a **history on each Order**. |
| 🛠️ | **Launch prep** | Dec 21 → Feb 14 | Sentry (#68), phone-number duplicates, drop impersonation leftovers, launch checklist. |

> [!NOTE]
> **Why the activity log is in v1:** KPIs can only be worked out from
> history the app has already kept. v1 starts from wiped data, so logging
> has to be running from launch day.

**Launch day:**

- [ ] Wipe the test data
- [ ] Release `dev` → `main`
- [ ] Check the `app_user` grants and row-level security in production
- [ ] Create the Store, invite the staff


## 📦 Phase 2 · Stock and staff KPIs

`Feb 15 → Apr 11` · `8 weeks` · 🔵 **later**

> [!TIP]
> **Goal:** sell from stock as well as pre-order, and see how each person
> on the team is doing.

### 📦 Inventory

`Feb 15 → Mar 28`

- Stock counted **per Combination**, on rows only for what's actually
  held, each with an auto-generated, editable **SKU**. No SKU on Product.
- Every change is a **movement** (bought in, sold, adjusted, with who and
  why), never a number overwritten.
- An Order Item either **draws from stock** or goes to the **Purchase
  Queue**. One from stock starts at Received, so there are no new statuses.
- **Over-buying fills stock:** the Purchase Queue can record more than
  was ordered.
- Removing an Option is blocked while stock exists for it.
- Stock value in Insights, at cost.

### 📊 Support Agent KPIs

`Mar 15 → Apr 11`

Built on the activity log, in Insights, per person and per period:

| KPI | From |
|---|---|
| 🧾 Orders logged, and their sales value | Orders placed |
| 📦 Items packed, Orders sent | Item and Order events |
| ⏱️ Received → Packed, Packed → Sent | Time between events |
| ❌ Cancellations by reason and by person | Cancel events |
| 🛒 Supplier: items bought, spend, how often short | Purchase events |

> [!WARNING]
> Agree with the staff what counts as good **before** showing rankings.


## 🏪 Phase 3 · New Stores

`Apr 12 → Jun 27` · `months 4–6` · 🔵 **later**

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


## 🔭 Horizon · months 6–12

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
