import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { listMemberships, requireUser, roleLabel, type AppRole } from "@/lib/auth";
import { AccountProvider } from "@/components/account-menu";
import { logoutAction } from "./actions";
import { CenterTabBar } from "@/components/ui/center-tab-bar";
import type { TabItem } from "@/components/ui/tab-bar";
import { Toaster } from "@/components/ui/sonner";

// Role-based tab set (PRD §4): each role's shell only shows what's relevant
// to their job, and both roles now share the exact same shape — one
// highest-value direct tab, Settings, Home in the middle. Small phones (the
// real target per docs/TECH_STACK.md §6) can't comfortably fit 5 tap
// targets in one bar, so everything else (for supplier: History, Products,
// Customers — for support_agent: Parcels, Products, Customers) moved to
// shortcuts on Home instead.
// Keyed on AppRole, not string: a role without an entry here would have
// been an undefined lookup and a runtime crash on the destructure below.
const NAV_BY_ROLE: Record<AppRole, { left: TabItem; right: TabItem }> = {
  // Admin leads with Insights — how the Store is doing is the one view only
  // they have. The Order log is a Home shortcut for them, like every other
  // record list (see home/page.tsx's SHORTCUTS_BY_ROLE).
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

// Session check happens here (a DB hit), not in proxy.ts — see
// src/proxy.ts and docs/TECH_STACK.md's architecture notes for why.
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();

  // A password someone else chose has to be replaced before anything else
  // happens. /change-password sits in the (auth) group, outside this layout,
  // so this cannot redirect to itself.
  if (user.mustChangePassword) redirect("/change-password");

  const { left, right } = NAV_BY_ROLE[user.role];

  // For the avatar menu's "Role · Store" line — one indexed lookup on
  // members, the same one Settings already makes.
  const memberships = await listMemberships(user.id);
  const storeName = memberships.find((m) => m.organizationId === user.organizationId)?.name;

  return (
    <AccountProvider
      account={{
        name: user.name,
        email: user.email,
        scope: storeName ? `${roleLabel(user.role)} · ${storeName}` : roleLabel(user.role),
        signOut: logoutAction,
      }}
    >
      <div className="mx-auto flex min-h-full w-full max-w-(--content-max) flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        <CenterTabBar left={[left]} right={[right]} homeHref="/home" />
        <Toaster />
      </div>
    </AccountProvider>
  );
}
