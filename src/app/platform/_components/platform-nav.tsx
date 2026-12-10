"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AccountMenu } from "@/components/account-menu";
import { Icon, type IconName } from "@/components/icon";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/lib/utils";

const ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: "/platform", label: "Home", icon: "home" },
  { href: "/platform/stores", label: "Stores", icon: "store" },
  { href: "/platform/users", label: "Users", icon: "users" },
];

/** The web layout's sidebar: an icon rail from `md`, labelled from `lg`.
 *  Phones don't get it — Home's shortcuts and back arrows do the job there. */
export function PlatformNav({ attention }: { attention: ReactNode }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Platform"
      className="hidden w-[76px] shrink-0 flex-col items-center gap-6 border-r border-line-hairline bg-surface-page px-4 py-5 md:flex lg:w-[212px] lg:items-stretch"
    >
      <div className="flex items-center gap-3 lg:px-1">
        <Logo size={32} />
        <div className="hidden lg:block">
          <div className="font-ui text-title font-bold text-text-strong">SuSeeOS</div>
          <div className="font-mono text-label tracking-label uppercase text-text-faint">Operator</div>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-1">
        {ITEMS.map(({ href, label, icon }) => {
          const active = href === "/platform" ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              title={label}
              className={cn(
                "ds-nav-link relative flex h-11 w-11 items-center justify-center gap-3 rounded-md font-ui text-body lg:w-full lg:justify-start lg:px-3",
                "transition-[background,color,scale] duration-fast ease-standard active:scale-[0.985] active:bg-surface-hover",
                "focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none",
                active
                  ? "bg-surface-raised font-semibold text-text-strong"
                  : "text-text-muted hover:bg-surface-hover hover:text-text-strong",
              )}
            >
              <Icon name={icon} size={18} />
              <span className="sr-only lg:not-sr-only">{label}</span>
              {href === "/platform" ? attention : null}
            </Link>
          );
        })}
      </div>

      <div className="border-line-hairline lg:border-t lg:pt-4">
        <AccountMenu wide />
      </div>
    </nav>
  );
}
