import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { listMemberships, requireUser, roleLabel } from "@/lib/auth";
import { AccountProvider } from "@/components/account-menu";
import { logoutAction } from "./actions";
import { CenterTabBar } from "@/components/ui/center-tab-bar";
import { NavRail } from "@/components/ui/nav-rail";
import { MENU_BY_ROLE, NAV_BY_ROLE } from "@/lib/nav";
import { Toaster } from "@/components/ui/sonner";

// Role-based navigation lives in src/lib/nav.ts: the phone tab bar, the
// tablet rail and Home's tiles all read it.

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
      {/* Phone: one centred column with the tab bar at its foot. Tablet
          (md:): the column limit lifts and the shell turns into a row — the
          nav rail on the left, the screen beside it — and the tab bar hides.
          Each screen decides its own width from there (Screen's `wide`). */}
      <div data-shell-nav className="mx-auto flex min-h-full w-full max-w-(--content-max) flex-1 flex-col md:h-full md:max-w-none md:flex-row">
        <NavRail primary={[left]} menu={MENU_BY_ROLE[user.role]} settings={right} homeHref="/home" />
        <div className="flex min-h-0 flex-1 flex-col md:min-w-0">{children}</div>
        <CenterTabBar left={[left]} right={[right]} homeHref="/home" className="md:hidden" />
        <Toaster />
      </div>
    </AccountProvider>
  );
}
