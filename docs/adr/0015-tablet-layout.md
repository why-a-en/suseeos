---
status: accepted
---

# Tablets get a rail, wide lists and side drawers

The app was built for a 375px phone, and on a tablet or iPad it showed
that phone column, 520px wide, in the middle of the screen. Admins and
Support Agents use iPads at the counter for longer sessions, and a list
of 40 orders is easier to scan as a table than as a stack of rows.

## Decision

**From 768px (`md:`), the shell changes. Below it, the phone app is
unchanged.** Every tablet rule is an `md:` or `lg:` override on top of
the phone styles (TECH_STACK §6), and each screen renders once: the phone
and tablet layouts swap with CSS, not by measuring the window, so nothing
flashes while the page hydrates.

- **A nav rail replaces the bottom tab bar** (`NavRail`, `--rail-w`). It
  lists every destination for the role, not only the tabs: the tab bar's
  items, then the Home-shortcut screens that a phone reaches through Home,
  then Settings and the account menu. Both lists come from `src/lib/nav.ts`,
  so the rail, the tab bar and Home can't disagree. The Platform console
  has its own web layout instead (a sidebar, tables and side panels; see
  `src/app/platform/_components/web.tsx`).
- **Screens are readable or wide.** By default a `Screen` is a centred
  680px column (`--content-readable`), which suits forms, detail pages and
  the order wizard. `<Screen wide>` uses the full width, for lists and
  dashboards.
- **Lists get a table view and a card view, with pages.** Orders, Customers,
  Products, Purchases, Staff, Unsourced and Parcels use `DataViews`. A toggle in the top bar picks table or cards, and
  each list remembers the last choice on the device (`localStorage`,
  `list-view:<list>`). Pages are 20 rows of table or 12 cards. Orders
  still loads from the server in pages (keyset); the pager numbers the
  pages loaded so far, and Next past the end loads more. Phones keep the
  existing scrolling lists.
- **To Purchase stays cards**, two per row. It is a work queue the
  Supplier goes down, not records to look up, so it gets no table.
- **Bottom sheets become right-hand drawers** (`--drawer-w`), and
  confirmation dialogs become centred dialogs. Same components, so every
  sheet in the app gets this without changes of its own.
- **Home keeps a New order button** in its top bar on a tablet, since the
  rail has no raised Home button to start an order from.

## Considered and rejected

- **A separate tablet app or route tree.** Twice the screens to keep in
  step, for a difference that is mostly layout.
- **Measuring the window in JavaScript** to choose phone or tablet
  components. It renders the wrong one first on the server, then swaps.
- **Only the tab-bar items in the rail.** On a phone the Home shortcuts
  are one tap from Home; on a tablet the rail has room, and going via
  Home was an extra step on every screen change.
- **Infinite scroll on tablets.** Pages let someone say "it's on page 3"
  and come back to it, which matters more at a counter than on a phone.
- **Server-side page numbers for Orders.** Counting every matching order
  on each load costs a query the phone list doesn't need; numbering the
  pages already loaded gives the same pager for the lists people use.

## Consequences

- A new list screen should use `DataViews` and `<Screen wide>`, and give a
  phone list as well. A new form or detail screen needs nothing: the
  readable column is the default.
- Something reached only through Home on a phone must also be added to
  `MENU_BY_ROLE`, or tablets won't show it in the rail.
- Sheet content has to work at both heights: a bottom sheet on a phone,
  a full-height drawer on a tablet.
