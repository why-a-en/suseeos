import type { AppRole } from "@/lib/auth";
import type { TabItem } from "@/components/ui/tab-bar";

// Where each role can go, in one place: the phone's tab bar, the tablet's
// nav rail and Home's menu tiles all read from here, so the three can't
// drift apart.

/** The phone tab bar: one highest-value direct tab, Settings, Home in the
 *  middle (PRD §4). Small phones (the real target per docs/TECH_STACK.md §6)
 *  can't comfortably fit 5 tap targets in one bar, so everything else lives
 *  in Home's menu instead. Keyed on AppRole, not string: a role without an
 *  entry here would have been an undefined lookup and a runtime crash. */
export const NAV_BY_ROLE: Record<AppRole, { left: TabItem; right: TabItem }> = {
  // Admin leads with Insights — how the Store is doing is the one view only
  // they have. The Order log is in Home's menu for them, like every other
  // record list.
  admin: {
    left: { href: "/insights", label: "Insights", icon: "chart-column" },
    right: { href: "/settings", label: "Settings", icon: "settings" },
  },
  support_agent: {
    left: { href: "/orders", label: "Orders", icon: "receipt" },
    right: { href: "/settings", label: "Settings", icon: "settings" },
  },
  supplier: {
    left: { href: "/purchase-queue", label: "To Purchase", icon: "shopping-cart" },
    right: { href: "/settings", label: "Settings", icon: "settings" },
  },
};

/** Home's menu. Not "shortcuts": on a phone, Home is the only way in for
 *  nearly all of these. A role's own tab-bar destinations stay out —
 *  repeating a tab here is the same place twice, one tap further away.
 *
 *  One order for every role: the life of an order first (ordered, bought,
 *  couldn't be bought, packed), then the records people look up, then
 *  what's rarely opened.
 *
 *  Admin's set is the union of the other two: the role is a superset, so an
 *  admin who also logs orders needs one account, not two.
 *
 *  On a tablet the nav rail lists these too (there's room), so Home hides
 *  its tiles there (docs/adr/0015-tablet-layout.md). */
export const MENU_BY_ROLE: Record<AppRole, TabItem[]> = {
  admin: [
    { href: "/orders", label: "Orders", icon: "receipt" },
    { href: "/purchase-queue", label: "To Purchase", icon: "shopping-cart" },
    { href: "/purchases", label: "Purchases", icon: "receipt-text" },
    { href: "/unsourced", label: "Unsourced", icon: "triangle-alert" },
    { href: "/parcels", label: "Parcels", icon: "box" },
    { href: "/products", label: "Products", icon: "package" },
    { href: "/customers", label: "Customers", icon: "users" },
    { href: "/admin/staff", label: "Staff", icon: "user-plus" },
  ],
  support_agent: [
    { href: "/parcels", label: "Parcels", icon: "box" },
    { href: "/products", label: "Products", icon: "package" },
    { href: "/customers", label: "Customers", icon: "users" },
    { href: "/unsourced", label: "Unsourced", icon: "triangle-alert" },
  ],
  supplier: [
    { href: "/purchases", label: "Purchases", icon: "receipt-text" },
    { href: "/unsourced", label: "Unsourced", icon: "triangle-alert" },
    { href: "/products", label: "Products", icon: "package" },
    { href: "/customers", label: "Customers", icon: "users" },
  ],
};
