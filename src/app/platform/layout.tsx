import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { requirePlatformUser } from "@/lib/auth";
import { Toaster } from "@/components/ui/sonner";
import { AccountProvider } from "@/components/account-menu";
import { listStores } from "@/services/platform";
import { operatorLogoutAction } from "./actions";
import { needsAttention } from "./_components/attention";
import { PlatformNav } from "./_components/platform-nav";

// The operator surface — completely separate from the tenant app. A
// phone column below `md`; from there up a web layout with a sidebar (an
// icon rail until `lg`). No tab bar, no Organization/Store scope, no tenant gates. requirePlatformUser()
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
      <div className="mx-auto flex min-h-full w-full max-w-(--content-max) flex-1 flex-col md:max-w-none md:flex-row">
        <PlatformNav
          attention={
            <Suspense>
              <AttentionCount />
            </Suspense>
          }
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
        <Toaster />
      </div>
    </AccountProvider>
  );
}

async function AttentionCount() {
  const count = needsAttention(await listStores()).length;
  if (count === 0) return null;
  return (
    <span className="absolute top-0.5 right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 font-ui text-[11px] font-bold text-accent-ink lg:static lg:ml-auto lg:h-[22px] lg:min-w-[22px]">
      {count}
      <span className="sr-only"> need attention</span>
    </span>
  );
}
