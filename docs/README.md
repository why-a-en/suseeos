# Docs

Start here. This page says which document answers which question, so
nobody — person or agent — has to read everything to find one fact.

Each fact lives in **one** place. Other docs link to it rather than
repeating it, because a repeated fact eventually disagrees with itself.

## What to read

| If you want to know… | Read | Kind |
|---|---|---|
| What a word means (Order Item, Combination, To buy) | [`CONTEXT.md`](../CONTEXT.md) | Living |
| What the app is, who it's for, what it won't do | [`PRD.md`](./PRD.md) | Living |
| What a screen does and what each button changes | [`features/`](./features/) | Living |
| What a table or column means | [`DATA_MODEL.md`](./DATA_MODEL.md) | Living |
| How the tables, statuses and flows fit together, as pictures | [`diagrams/`](./diagrams/) | Living |
| What it's built with | [`TECH_STACK.md`](./TECH_STACK.md) | Living |
| When the architecture should change, and to what | [`ARCHITECTURE_ROADMAP.md`](./ARCHITECTURE_ROADMAP.md) | Living |
| What's being built now, next, later | [`roadmap.md`](./roadmap.md) | Living |
| **Why** something was decided | [`adr/`](./adr/) | Record |
| How a big change is being carried out, step by step | [`plans/`](./plans/) | Temporary |
| What we found out about a question | [`research/`](./research/) | Record |

**Living** docs describe the app as it is today. When the app changes,
they change in the same pull request.

**Record** docs describe a moment. They are never edited to match today:
an ADR that no longer holds is *superseded* by a new one, which says so in
its header.

**Temporary** docs get a **Shipped** status line once the work they plan
has landed, and stay where they are: code comments and ADRs link to them.

**Section numbers in PRD.md and anchors in TECH_STACK.md are cited from
code comments and ADRs.** Add new sections at the end of their group;
don't renumber or rename headings.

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
6. **A change to what a diagram shows updates its source in the same
   PR.** See Diagrams below.
7. **A doc or diagram with a page gets its page rebuilt.** See below.

## Diagrams

Diagrams are drawn with [Archify](https://github.com/tt-a1i/archify). Each
one is a JSON source in [`diagrams/`](./diagrams/), committed and reviewed
like code; Archify renders it to an interactive page.

| Diagram (interactive) | Picture | Source | Shows | Shown in |
|---|---|---|---|---|
| [Data model](https://claude.ai/artifact/9cVENX52iRapxDbY1U562Y) | [SVG](./diagrams/data-model.erd.svg) | [`data-model.erd.json`](./diagrams/data-model.erd.json) | All 21 tables and every column, grouped by area | DATA_MODEL §1 |
| [Order Item lifecycle](https://claude.ai/artifact/UgnkHaCf1jLGvcmqkbAqa1) | [SVG](./diagrams/order-item.lifecycle.svg) | [`order-item.lifecycle.json`](./diagrams/order-item.lifecycle.json) | How an item's status moves, and the Order's worked-out status | root README, DATA_MODEL §1 |
| [Recording a purchase](https://claude.ai/artifact/NxFgstBcm2YRUKUD1Hq3v1) | [SVG](./diagrams/purchase-queue.workflow.svg) | [`purchase-queue.workflow.json`](./diagrams/purchase-queue.workflow.json) | The Purchase Queue, from the buy sheet to where each line ends up, Unsourced included | Purchase Queue doc |

**On GitHub**, docs show the SVG picture; click it, or the diagram's name
above, for the interactive page (on claude.ai, private to the owner unless
shared). The JSON source is what you edit, not something to read.

- **Every box cites its code.** Each table, state or step carries the
  file and lines it comes from, pinned to a commit in `meta.repository`.
  Archify checks every citation against that commit when it renders.
- **Rendering** (Archify installed as a Claude Code skill):
  `node ~/.claude/skills/archify/bin/archify.mjs finalize <type> docs/diagrams/<name>.<type>.json .archify/<name>/<name>.html --repo-root . --json`.
  Output goes to `.archify/`, which git ignores; the page is published, not
  committed.
- **The pictures are committed:** each diagram's static SVG export
  (`<name>.<type>.svg`, light and dark in one file) sits beside its source,
  because GitHub can't show the interactive page. Re-export it whenever its
  source changes:
  `node ~/.claude/skills/archify/bin/export-svg.mjs .archify/<name>/<name>.html docs/diagrams/<name>.<type>.svg auto`.
  Doc pages embed the SVG when they're built, so rebuild the pages that
  show it too.
- **When the code changes**, update the source, move `meta.repository.revision`
  to a commit that has the change (on GitHub, so links work), fix any
  citation whose lines moved, re-render, and republish to the same link.

## Readable pages

Each doc can also be published as a page on claude.ai, so it reads well
on a phone and can be shared without GitHub access. The Markdown here is
still the source of truth; a page is a generated copy, never edited by
hand.

- [`pages.json`](./pages.json) lists every doc and diagram that has a
  page, and the page's link. Links between docs go to each other's pages
  when both exist, and to GitHub otherwise.
- `node scripts/docs-pages.mts <out-dir> [doc paths…]` builds the doc
  pages (every `.md` in `pages.json` when no paths are given), using
  `scripts/docs-page.html` as the layout. Diagram pages are Archify's own
  output (see Diagrams).
- When a doc with a page changes, rebuild its page and republish it to
  the same link. A new doc gets a new page: add it to `pages.json`,
  publish, record the link, then rebuild the pages that link to it.

## For agents

Before changing a feature, read its doc in `features/`, then the ADRs it
links. After changing it, update the doc's Actions and Rules to match what
the code now does — and if the code and the doc disagree before you've
touched anything, say so rather than silently picking one.
