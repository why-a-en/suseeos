# Docs

Start here. This page says which document answers which question, so
nobody — person or agent — has to read everything to find one fact.

Each fact lives in **one** place. Other docs link to it rather than
repeating it, because a repeated fact eventually disagrees with itself.

## What to read

| If you want to know… | Read | Kind |
|---|---|---|
| What a word means (Order Item, Combination, To buy) | [`CONTEXT.md`](../CONTEXT.md) | Living |
| What the app is, who it's for, what it won't do | [`PRD.md`](./PRD.md) → becomes `product.md` | Living |
| What a screen does and what each button changes | [`features/`](./features/) | Living |
| What a table or column means | [`DATA_MODEL.md`](./DATA_MODEL.md) | Living |
| How it's built, and what would make us change that | [`TECH_STACK.md`](./TECH_STACK.md), [`ARCHITECTURE_ROADMAP.md`](./ARCHITECTURE_ROADMAP.md) → become `architecture.md` | Living |
| What's being built now, next, later | `roadmap.md` (to write) | Living |
| **Why** something was decided | [`adr/`](./adr/) | Record |
| How a big change is being carried out, step by step | [`plans/`](./plans/) | Temporary |
| What we found out about a question | [`research/`](./research/) | Record |

**Living** docs describe the app as it is today. When the app changes,
they change in the same pull request.

**Record** docs describe a moment. They are never edited to match today:
an ADR that no longer holds is *superseded* by a new one, which says so in
its header.

**Temporary** docs are deleted, or moved to an `archive/` folder, once the
work they plan has shipped.

## How the docs split the work

| | Feature doc | DATA_MODEL | ADR |
|---|---|---|---|
| Answers | **What** happens | What the data **means** | **Why** we chose this |
| Names tables | Yes | Yes, in full | When relevant |
| Names columns | No | Yes | When relevant |
| Changes when | Behaviour changes | A migration ships | Never (superseded instead) |

A feature doc says "recording a purchase moves the bought lines to
Purchased and creates a Purchase" and names the tables. It does not list
columns or SQL: that's DATA_MODEL's job and `src/db/schema.ts` is the
truth. Each action points at the function that does it, so a doc that has
drifted from the code is easy to catch.

## Features

One doc per thing a person does in the app — not per screen, not per pull
request. Written from [`features/_template.md`](./features/_template.md).

| Feature | Doc | Who uses it |
|---|---|---|
| Purchase Queue | [purchase-queue.md](./features/purchase-queue.md) | Supplier, Admin |
| Purchases | to write | Supplier, Admin |
| Orders | to write | Support Agent, Admin |
| Parcels | to write | Support Agent, Admin |
| Products & pricing | to write | Support Agent, Admin |
| Customers | to write | Support Agent, Admin |
| Staff & invitations | to write | Admin |
| Insights | to write | Admin |
| Platform console | to write | Platform Admin |
| Sign-in & accounts | to write | Everyone |

Inventory and Payments get a doc when they're designed — the doc is
written alongside the ADR, before the code.

## Rules for changing the docs

1. **A pull request that changes what a feature does updates its feature
   doc.** Same PR, not a follow-up.
2. **A migration updates `DATA_MODEL.md`.** Same PR.
3. **A new or renamed domain word updates `CONTEXT.md`.**
4. **A decision someone might later ask "why?" about gets an ADR.**
   Numbered in order, never edited after it's accepted.
5. **Plain language first.** The owner reads these too. If a sentence
   only makes sense to someone who has read the code, rewrite it, and
   put the code pointer in the `Code` column instead.
6. **A doc with a page gets its page rebuilt.** See below.

## Readable pages

Each doc can also be published as a page on claude.ai, so it reads well
on a phone and can be shared without GitHub access. The Markdown here is
still the source of truth; a page is a generated copy, never edited by
hand.

- [`pages.json`](./pages.json) lists every doc that has a page and the
  page's link. Links between docs go to each other's pages when both
  exist, and to GitHub otherwise.
- `node scripts/docs-pages.mts <out-dir> [doc paths…]` builds the pages
  (every doc in `pages.json` when no paths are given), using
  `scripts/docs-page.html` as the layout.
- When a doc with a page changes, rebuild its page and republish it to
  the same link. A new doc gets a new page: add it to `pages.json`,
  publish, record the link, then rebuild the pages that link to it.

## For agents

Before changing a feature, read its doc in `features/`, then the ADRs it
links. After changing it, update the doc's Actions and Rules to match what
the code now does — and if the code and the doc disagree before you've
touched anything, say so rather than silently picking one.
