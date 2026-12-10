import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { IconButton } from "@/components/ui/icon-button";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { cn } from "@/lib/utils";

// The web layout's pieces, from `md` up. Each operator screen renders its
// phone Screen (`md:hidden`) and one of these side by side, sharing state;
// CSS picks which shows, so there's no flash of the wrong one on load.

/** A row in one of these tables that a click opens. */
export const ROW_LINK =
  "relative transition-colors duration-fast ease-standard hover:bg-surface-hover active:bg-surface-hover";

/** On the link or button inside a ROW_LINK row: its hit area is the row. */
export const ROW_HIT =
  "text-left outline-none after:absolute after:inset-0 focus-visible:after:shadow-[inset_0_0_0_2px_var(--color-line-focus)]";

/** An AlertDialog is a bottom sheet on a phone; centred on a wide screen. */
export const WEB_DIALOG = "md:inset-0 md:m-auto md:h-fit md:max-w-md md:overflow-hidden md:rounded-lg md:border md:[&_[data-slot=alert-dialog-footer]]:pb-5";

export function WebPage({ panelOpen = false, children }: {
  /** A SideSheet is open: where there's room, make space beside it. */
  panelOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <Screen className={cn("hidden md:flex", panelOpen && "xl:pr-(--side-panel-w)")}>
      <ScrollBody>
        <main className="mx-auto grid w-full max-w-[1224px] grid-cols-[minmax(0,1fr)] gap-5.5 px-8 pt-7 pb-10">
          {children}
        </main>
      </ScrollBody>
    </Screen>
  );
}

export function WebHeader({
  title,
  sub,
  badge,
  back,
  action,
}: {
  title: string;
  sub?: ReactNode;
  badge?: ReactNode;
  back?: { href: string; label: string };
  action?: ReactNode;
}) {
  return (
    <header className="flex min-h-12 items-center gap-3">
      {back ? <IconButton icon="arrow-left" label={back.label} href={back.href} className="-ml-3" /> : null}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="truncate font-ui text-[26px] leading-8 font-bold tracking-[-0.03em] text-text-strong">{title}</h1>
          {badge}
        </div>
        {sub ? <div className="pt-0.5 font-ui text-small text-text-muted">{sub}</div> : null}
      </div>
      {action}
    </header>
  );
}

export function WebSection({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="flex justify-between gap-3 pb-2.5 font-mono text-[11px] tracking-label uppercase text-text-muted">
        <h2 className="font-mono text-[11px] font-normal tracking-label text-text-muted">{title}</h2>
        {right ? <span>{right}</span> : null}
      </div>
      {children}
    </section>
  );
}

export function WebToolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-3">{children}</div>;
}

export function WebTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto rounded-md border border-line-hairline bg-surface-card">
      <table
        className={cn(
          "w-full min-w-[600px] border-collapse font-ui text-[14px] text-text-body",
          "[&_tbody>tr:not(:last-child)]:border-b [&_thead>tr]:border-b [&_tr]:border-line-hairline",
          className,
        )}
      >
        {children}
      </table>
    </div>
  );
}

export function Th({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      className={cn("px-4 py-3 text-left font-mono text-label font-medium tracking-label uppercase text-text-faint", className)}
      {...props}
    />
  );
}

export function Td({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("px-4 py-2.5 align-middle", className)} {...props} />;
}

/** A leading mark with a name over a quieter line. */
export function Identity({ mark, name, sub }: { mark: ReactNode; name: ReactNode; sub: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {mark}
      <div className="min-w-0">
        <div className="font-ui text-body-strong font-semibold text-text-strong">{name}</div>
        <div className="font-ui text-small [overflow-wrap:anywhere] text-text-faint">{sub}</div>
      </div>
    </div>
  );
}

/** A Store's name, linking to its page. */
export function StoreLink({ id, name, className }: { id: string; name: string; className?: string }) {
  return (
    <Link href={`/platform/stores/${id}`} className={cn("ds-nav-link text-text-strong", className)}>
      {name}
    </Link>
  );
}

/** "Open ›" affordance at the end of a linked card. */
export function OpenHint() {
  return (
    <span className="flex shrink-0 items-center gap-1 font-ui text-small text-text-muted">
      Open
      <Icon name="chevron-right" size={16} />
    </span>
  );
}
