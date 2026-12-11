"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icon";
import { Logo } from "@/components/ui/logo";
import { AccountMenu } from "@/components/account-menu";
import { cn } from "@/lib/utils";
import { requestNavigation } from "@/lib/navigation-guard";
import type { TabItem } from "@/components/ui/tab-bar";

/** Tablet navigation (≥768px, `md:`): a column pinned to the left edge in
 *  place of the phone's bottom bar (CenterTabBar, hidden at the same
 *  breakpoint). See docs/adr/0015-tablet-layout.md.
 *
 *  A tablet has the room a phone bar doesn't, so the rail lists the role's
 *  tab AND every Home-menu destination — any screen is one tap away, and
 *  Home hides its tiles at this size. Home keeps the shape it has on the
 *  phone: the one filled circle, so it reads as the same place.
 *
 *  Same real-route Link navigation and navigation guard as CenterTabBar.
 *  Items are full-width rows pinned to the rail's edge, so press is a fill
 *  (`active:bg-surface-hover`), not a scale — CLAUDE.md "Every press is
 *  felt". The account avatar moves here from the TopBar, which hides its
 *  own at this size. */
export function NavRail({
  primary,
  menu,
  settings,
  homeHref,
  className,
}: {
  primary: TabItem[];
  menu: TabItem[];
  settings: TabItem;
  homeHref: string;
  className?: string;
}) {
  const pathname = usePathname();
  const isOn = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const homeOn = isOn(homeHref);

  function item(it: TabItem) {
    const on = isOn(it.href);
    return (
      <Link
        key={it.href}
        href={it.href}
        aria-current={on ? "page" : undefined}
        onNavigate={(e) => {
          if (requestNavigation(it.href)) e.preventDefault();
        }}
        className={cn(
          "ds-nav-link relative flex min-h-(--tap-min) shrink-0 flex-col items-center justify-center gap-1 px-1 py-2",
          "transition-colors duration-fast ease-standard hover:bg-surface-hover active:bg-surface-hover",
          on ? "text-accent-text" : "text-text-faint",
        )}
      >
        {on ? <span aria-hidden className="absolute inset-y-3 left-0 w-0.5 rounded-r-full bg-accent" /> : null}
        <span className="relative flex">
          <Icon name={it.icon} size={20} strokeWidth={on ? 2.25 : 1.75} />
          {it.count ? (
            <span className="absolute -top-1.5 -right-2.5 flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-accent px-1 font-mono text-[8px] text-accent-ink">
              {it.count}
            </span>
          ) : null}
        </span>
        <span className="max-w-full truncate text-center font-mono text-[9px] tracking-[0.06em] uppercase">{it.label}</span>
      </Link>
    );
  }

  return (
    <nav
      aria-label="Main"
      className={cn(
        "hidden h-full w-(--rail-w) shrink-0 flex-col border-r border-line-hairline bg-surface-card md:flex",
        className,
      )}
    >
      <div className="flex shrink-0 justify-center pt-4 pb-3">
        <Logo size={24} />
      </div>

      <div className="flex shrink-0 justify-center pb-2">
        <Link
          href={homeHref}
          aria-label="Home"
          aria-current={homeOn ? "page" : undefined}
          title="Home"
          onNavigate={(e) => {
            if (requestNavigation(homeHref)) e.preventDefault();
          }}
          className={cn(
            "ds-nav-link group flex size-[52px] items-center justify-center rounded-full bg-accent text-accent-ink shadow-raised",
            "transition-shadow duration-fast ease-standard",
            homeOn && "shadow-[0_0_0_3px_var(--surface-card),0_0_0_4.5px_var(--accent)]",
          )}
        >
          <Icon
            name="home"
            size={22}
            strokeWidth={homeOn ? 2.25 : 1.75}
            className="transition-transform duration-fast ease-spring group-active:scale-90 group-active:ease-standard"
          />
        </Link>
      </div>

      {/* The middle scrolls on its own: an Admin's eight menu items plus the
          rest fit a portrait iPad but not every landscape height. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none]">
        {primary.map(item)}
        <div aria-hidden className="mx-5 my-1.5 h-px shrink-0 bg-line-hairline" />
        {menu.map(item)}
      </div>

      <div className="flex shrink-0 flex-col border-t border-line-hairline pt-1 pb-[max(var(--space-4),env(safe-area-inset-bottom))]">
        {item(settings)}
        <div className="flex justify-center pt-2">
          <AccountMenu side="right" align="end" />
        </div>
      </div>
    </nav>
  );
}
