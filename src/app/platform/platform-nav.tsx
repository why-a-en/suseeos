"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/ui/logo";
import { AccountMenu } from "@/components/account-menu";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/platform", label: "Home", exact: true },
  { href: "/platform/stores", label: "Stores" },
  { href: "/platform/users", label: "Users" },
];

/** The operator console's tablet header (≥768px). The console has no tab
 *  bar on any size — on a phone it's reached through Platform Home's links —
 *  but a tablet has room to put its three places in one row, so they're one
 *  tap from anywhere. Hidden on a phone. Carries the mark and the avatar,
 *  so brand TopBars under it drop theirs (data-shell-nav, see TopBar).
 *  docs/adr/0015-tablet-layout.md. */
export function PlatformNav() {
  const pathname = usePathname();
  return (
    <header className="hidden h-(--bar-top-h) shrink-0 items-center gap-3 border-b border-line-hairline bg-surface-card px-6 md:flex">
      <Logo size={22} />
      <span className="flex-1 font-ui text-body-strong text-text-strong">Platform</span>
      <nav aria-label="Console" className="flex gap-1">
        {ITEMS.map((it) => {
          const on = it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");
          return (
            <Link
              key={it.href}
              href={it.href}
              aria-current={on ? "page" : undefined}
              className={cn(
                "ds-nav-link flex h-(--control-h-md) items-center rounded-sm px-4 font-ui text-body",
                "transition-[background-color,color,scale] duration-fast ease-standard active:scale-[0.985] hover:bg-surface-hover active:bg-surface-hover",
                on ? "bg-surface-raised font-semibold text-text-strong" : "text-text-muted",
              )}
            >
              {it.label}
            </Link>
          );
        })}
      </nav>
      <AccountMenu />
    </header>
  );
}
