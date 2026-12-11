"use client";

import { createContext, useContext, type ReactNode } from "react";
import { Popover } from "radix-ui";
import { Icon } from "@/components/icon";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/initials";

/**
 * Who is signed in, for the avatar menu every brand screen's TopBar carries.
 *
 * Provided once per shell — (dashboard)/layout.tsx for tenant roles,
 * platform/layout.tsx for operators — rather than threaded through each
 * page, so "every top-level screen has the menu" is a property of TopBar's
 * `brand` prop and can't be forgotten on a new tab. Outside a provider
 * (the auth screens) the menu simply doesn't render.
 */
export type Account = {
  name: string;
  email: string;
  /** One short line under the email: "Support · Shwe Bazaar",
   *  "Platform operator". */
  scope: string;
  /** A server action — each shell passes its own sign-out. */
  signOut: () => Promise<void>;
};

const AccountContext = createContext<Account | null>(null);

export function AccountProvider({ account, children }: { account: Account; children: ReactNode }) {
  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>;
}

/**
 * The avatar at the trailing edge of a brand TopBar. A Popover rather than a
 * DropdownMenu on purpose: the theme row is the real ThemeToggle switch, a
 * focusable control of its own, and a menu's roving focus would swallow it —
 * in a popover the switch and Sign out are both ordinary Tab stops.
 */
export function AccountMenu({
  side = "bottom",
  align = "end",
}: {
  /** Where the panel opens. The TopBar avatar drops down; the tablet nav
   *  rail's avatar sits at the bottom-left, so its panel opens to the right
   *  and aligns to the bottom edge. */
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
} = {}) {
  const account = useContext(AccountContext);
  if (!account) return null;

  const mark = initials(account.name);

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label={`Account — ${account.name}`}
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface-raised",
          "font-ui text-small-strong text-text-strong",
          "transition-transform duration-fast ease-standard active:scale-90",
          "data-[state=open]:border-line-focus focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none",
        )}
      >
        {mark}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={12}
          className={cn(
            "z-60 w-[min(280px,calc(100vw-24px))] overflow-hidden rounded-md border border-line-strong bg-surface-card shadow-dialog outline-none",
            "data-[state=open]:animate-scrim-in data-[state=closed]:animate-scrim-out",
          )}
        >
          <div className="flex items-center gap-3 border-b border-line-hairline px-4 py-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-raised font-ui text-small-strong text-text-strong">
              {mark}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate font-ui text-body-strong text-text-strong">{account.name}</div>
              <div className="truncate font-ui text-small text-text-faint">{account.email}</div>
              <div className="mt-1 truncate font-mono text-label tracking-label uppercase text-text-muted">
                {account.scope}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-line-hairline px-4 py-2.5">
            <Icon name="moon-star" size={18} className="shrink-0 text-text-faint" />
            <span className="flex-1 font-ui text-body text-text-strong">Theme</span>
            <ThemeToggle />
          </div>

          <form action={account.signOut}>
            <button
              type="submit"
              className={cn(
                "flex w-full items-center gap-3 px-4 py-3.5 text-left font-ui text-body text-text-strong",
                "transition-colors duration-fast ease-standard hover:bg-surface-hover active:bg-surface-hover",
                "focus-visible:bg-surface-hover focus-visible:outline-none",
              )}
            >
              <Icon name="log-out" size={18} className="shrink-0 text-text-faint" />
              Sign out
            </button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
