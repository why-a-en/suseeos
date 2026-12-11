"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icon";
import { ScrollBody } from "@/components/ui/screen";
import { cn } from "@/lib/utils";

/*
 * Lists on a tablet (≥768px). A phone keeps its own full-bleed rows — this
 * only takes over at `md:`. On a tablet every record list offers the same
 * two views, a table to scan and compare and cards to browse, with numbered
 * pages under both. docs/adr/0015-tablet-layout.md.
 *
 * The phone list and the tablet views are both rendered and switched with
 * CSS, not a JS media query, so the server's HTML is already right for the
 * device and there's no flash of the wrong layout on load. The tablet side
 * only ever holds one page of rows.
 */

export type ListView = "table" | "cards";

const STORAGE_PREFIX = "list-view:";
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

function read(key: string): ListView {
  try {
    return localStorage.getItem(STORAGE_PREFIX + key) === "cards" ? "cards" : "table";
  } catch {
    return "table";
  }
}

/** The view the person last picked for this list, remembered on this
 *  device. Table until they choose otherwise; the server always renders
 *  the table (it can't see localStorage). */
export function useListView(key: string): [ListView, (view: ListView) => void] {
  const view = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => "table" as const,
  );
  function set(next: ListView) {
    try {
      localStorage.setItem(STORAGE_PREFIX + key, next);
    } catch {
      // Private mode / storage full: the choice just won't persist.
    }
    listeners.forEach((l) => l());
  }
  return [view, set];
}

/** Table / Cards switch. Tablet only — hidden on a phone, which has one
 *  list. Sits in the screen's TopBar `right` slot. */
export function ViewToggle({
  value,
  onChange,
  className,
}: {
  value: ListView;
  onChange: (view: ListView) => void;
  className?: string;
}) {
  const options: { value: ListView; label: string; icon: "rows-3" | "layout-grid" }[] = [
    { value: "table", label: "Table view", icon: "rows-3" },
    { value: "cards", label: "Card view", icon: "layout-grid" },
  ];
  return (
    <div
      role="radiogroup"
      aria-label="View"
      className={cn("hidden shrink-0 overflow-hidden rounded-sm border border-line-strong md:flex", className)}
    >
      {options.map((o, i) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.label}
            title={o.label}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex h-(--control-h-md) w-11 items-center justify-center",
              "transition-[background-color,color] duration-fast ease-standard active:bg-surface-hover",
              i > 0 && "border-l border-line-strong",
              on ? "bg-accent text-accent-ink active:bg-accent-press" : "text-text-muted hover:bg-surface-hover",
            )}
          >
            <Icon name={o.icon} size={17} strokeWidth={on ? 2.25 : 1.75} />
          </button>
        );
      })}
    </div>
  );
}

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Applied to the header and every cell: width, `text-right`, or
   *  `hidden lg:table-cell` for a column a portrait tablet can't fit. */
  className?: string;
}

const PAGE_SIZE: Record<ListView, number> = { table: 20, cards: 12 };

/**
 * One list, two sizes. `phone` is the screen's existing list, shown below
 * `md:` exactly as before. From `md:` up, the same `rows` show as `columns`
 * (a table) or `card` (a grid), a page at a time.
 *
 * Lists that load everything up front page in memory. Orders, which loads
 * by cursor, passes `hasMore`/`onLoadMore`: the pager numbers the pages
 * already loaded, and Next past the last one fetches the next batch through
 * the same cursor, so rows still never shift under the reader.
 */
export function DataViews<T>({
  rows,
  rowKey,
  rowHref,
  onSelect,
  rowLabel,
  columns,
  card,
  view,
  phone,
  empty,
  noun,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  resetKey,
  className,
}: {
  rows: T[];
  rowKey: (row: T) => string;
  /** Where a row goes when tapped; omit (or return undefined for one row)
   *  where it opens nothing. */
  rowHref?: (row: T) => string | undefined;
  /** For rows that open a sheet over the list rather than a page (Platform
   *  Users). Used where `rowHref` gives nothing. */
  onSelect?: (row: T) => void;
  /** Accessible name for the row's link, e.g. the customer's name. */
  rowLabel: (row: T) => string;
  columns: Column<T>[];
  /** The body of one card; DataViews supplies the card itself. */
  card: (row: T) => ReactNode;
  view: ListView;
  /** The phone list, unchanged — rendered inside its own ScrollBody. */
  phone: ReactNode;
  /** Shown on a tablet when there are no rows. */
  empty: ReactNode;
  /** Plural noun for the range line: "1–20 of 48 orders". */
  noun: string;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  /** Change it (e.g. the active filters) to send the pager back to page 1. */
  resetKey?: string;
  className?: string;
}) {
  const router = useRouter();
  const size = PAGE_SIZE[view];
  const [wanted, setWanted] = useState(0);
  const [seen, setSeen] = useState({ resetKey, view });
  if (seen.resetKey !== resetKey || seen.view !== view) {
    setSeen({ resetKey, view });
    setWanted(0);
  }

  const loadedPages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(wanted, loadedPages - 1);
  const start = page * size;
  const visible = rows.slice(start, start + size);
  const atEnd = page === loadedPages - 1;

  function next() {
    if (!atEnd) return setWanted(page + 1);
    if (hasMore && onLoadMore) {
      // The page clamps to what's loaded until the batch lands, then moves.
      setWanted(page + 1);
      onLoadMore();
    }
  }

  // Up to five numbered buttons around the current page.
  const first = Math.max(0, Math.min(page - 2, loadedPages - 5));
  const numbers = Array.from({ length: Math.min(5, loadedPages) }, (_, i) => first + i);

  return (
    <>
      <ScrollBody className={cn("md:hidden", className)}>{phone}</ScrollBody>

      <div className={cn("hidden min-h-0 flex-1 flex-col md:flex", className)}>
        <ScrollBody>
          {rows.length === 0 ? (
            empty
          ) : view === "table" ? (
            <div className="px-6 pt-1 pb-6">
              <table className="w-full border-separate border-spacing-0 overflow-hidden rounded-md border border-line-hairline bg-surface-card text-left">
                <thead>
                  <tr>
                    {columns.map((c) => (
                      <th
                        key={c.key}
                        scope="col"
                        className={cn(
                          "h-10 border-b border-line-strong px-4 font-mono text-label font-normal tracking-label whitespace-nowrap text-text-faint uppercase",
                          c.className,
                        )}
                      >
                        {c.header}
                      </th>
                    ))}
                    {rowHref || onSelect ? <th aria-hidden className="w-10 border-b border-line-strong" /> : null}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row, i) => {
                    const href = rowHref?.(row);
                    const select = !href && onSelect ? () => onSelect(row) : undefined;
                    const pressable = Boolean(href || select);
                    const last = i === visible.length - 1;
                    return (
                      <tr
                        key={rowKey(row)}
                        // The whole row is the target; the link in the first
                        // cell is what a keyboard or screen reader reaches.
                        onClick={href ? () => router.push(href) : select}
                        className={cn(
                          "bg-surface-page font-ui text-body text-text-body",
                          pressable &&
                            "cursor-pointer transition-colors duration-instant ease-standard hover:bg-surface-hover active:bg-surface-hover",
                        )}
                      >
                        {columns.map((c, ci) => (
                          <td
                            key={c.key}
                            className={cn("h-14 px-4 align-middle whitespace-nowrap", !last && "border-b border-line-hairline", c.className)}
                          >
                            {ci === 0 && href ? (
                              <Link
                                href={href}
                                aria-label={rowLabel(row)}
                                onClick={(e) => e.stopPropagation()}
                                className="ds-nav-link block min-w-0 text-inherit"
                              >
                                {c.cell(row)}
                              </Link>
                            ) : ci === 0 && select ? (
                              <button
                                type="button"
                                aria-label={rowLabel(row)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  select();
                                }}
                                className="block min-w-0 text-left text-inherit outline-none focus-visible:shadow-[var(--focus-ring)]"
                              >
                                {c.cell(row)}
                              </button>
                            ) : (
                              c.cell(row)
                            )}
                          </td>
                        ))}
                        {pressable ? (
                          <td aria-hidden className={cn("h-14 pr-3 text-right text-text-faint", !last && "border-b border-line-hairline")}>
                            <Icon name="chevron-right" size={16} />
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 px-6 pt-1 pb-6 lg:grid-cols-3">
              {visible.map((row) => {
                const href = rowHref?.(row);
                const body = card(row);
                const shell =
                  "flex min-w-0 flex-col gap-3 rounded-md border border-line-hairline bg-surface-card p-4 text-text-body shadow-raised";
                if (!href && onSelect)
                  return (
                    <button
                      key={rowKey(row)}
                      type="button"
                      aria-label={rowLabel(row)}
                      onClick={() => onSelect(row)}
                      className={cn(shell, "text-left transition-transform duration-fast ease-standard active:scale-[0.985]")}
                    >
                      {body}
                    </button>
                  );
                return href ? (
                  <Link
                    key={rowKey(row)}
                    href={href}
                    aria-label={rowLabel(row)}
                    className={cn(
                      "ds-nav-link",
                      shell,
                      "transition-transform duration-fast ease-standard active:scale-[0.985]",
                    )}
                  >
                    {body}
                  </Link>
                ) : (
                  <div key={rowKey(row)} className={shell}>
                    {body}
                  </div>
                );
              })}
            </div>
          )}
        </ScrollBody>

        {rows.length > 0 ? (
          <nav
            aria-label="Pages"
            className="flex shrink-0 items-center gap-2 border-t border-line-hairline bg-surface-page px-6 py-3"
          >
            <span className="flex-1 font-mono text-label tracking-label text-text-faint uppercase [font-variant-numeric:tabular-nums]">
              {start + 1}–{start + visible.length} of {rows.length}
              {hasMore ? "+" : ""} {noun}
            </span>
            <PagerButton label="Previous page" icon="chevron-left" disabled={page === 0} onClick={() => setWanted(page - 1)} />
            {numbers.map((n) => (
              <PagerButton key={n} current={n === page} onClick={() => setWanted(n)}>
                {n + 1}
              </PagerButton>
            ))}
            <PagerButton
              label={loadingMore ? "Loading" : "Next page"}
              icon="chevron-right"
              disabled={loadingMore || (atEnd && !hasMore)}
              onClick={next}
            />
          </nav>
        ) : null}
      </div>
    </>
  );
}

function PagerButton({
  children,
  label,
  icon,
  current = false,
  disabled = false,
  onClick,
}: {
  children?: ReactNode;
  label?: string;
  icon?: "chevron-left" | "chevron-right";
  current?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={current ? "page" : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-(--control-h-md) min-w-(--control-h-md) items-center justify-center rounded-sm border px-2 font-ui text-small [font-variant-numeric:tabular-nums]",
        "transition-[background-color,scale] duration-fast ease-standard active:scale-95",
        "disabled:pointer-events-none disabled:opacity-40",
        current
          ? "border-accent bg-accent font-semibold text-accent-ink"
          : "border-line-strong text-text-body hover:bg-surface-hover active:bg-surface-hover",
      )}
    >
      {icon ? <Icon name={icon} size={16} /> : children}
    </button>
  );
}
