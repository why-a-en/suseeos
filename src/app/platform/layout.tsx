import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { requirePlatformUser } from "@/lib/auth";
import { Toaster } from "@/components/ui/sonner";
import { AccountProvider } from "@/components/account-menu";
import { operatorLogoutAction } from "./actions";
import { PlatformNav } from "./platform-nav";

// The operator surface — completely separate from the tenant app. No tab
// bar, no Organization/Store scope, no tenant gates. requirePlatformUser()
// bounces a tenant user to `/`; a signed-out visitor to `/login`.
//
// A platform operator has no `members` row and never sees `/orders`,
// `/settings`, etc. — the console manages Stores and their users from the
// outside and never acts inside a client's account. See ADR-0002 and
// src/lib/auth.
export default async function PlatformLayout({ children }: { children: ReactNode }) {
  const user = await requirePlatformUser();
  // Same forced-change gate (dashboard)/layout.tsx carries for tenant
  // sessions — an operator-resets-operator password (docs/adr/0007) needs
  // this to actually mean anything; without it the flag just sits there.
  if (user.mustChangePassword) redirect("/change-password");

  return (
    <AccountProvider
      account={{ name: user.name, email: user.email, scope: "Platform operator", signOut: operatorLogoutAction }}
    >
      {/* Phone: one centred column. Tablet (md:): full width under the
          console's own header (PlatformNav); each screen picks its width
          (Screen's `wide`). */}
      <div data-shell-nav className="mx-auto flex min-h-full w-full max-w-(--content-max) flex-1 flex-col md:h-full md:max-w-none">
        <PlatformNav />
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        <Toaster />
      </div>
    </AccountProvider>
  );
}
