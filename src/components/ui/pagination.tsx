"use client";

import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { pageItems } from "@/lib/pagination";
import { cn } from "@/lib/utils";

/** Page controls under a table: "21–40 of 63" and numbered pages. Renders
 *  nothing when everything fits on one page. `page` is 1-based and must
 *  already be in range (clampPage in lib/pagination). */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  className,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  className?: string;
}) {
  const pageCount = Math.ceil(total / pageSize);
  if (pageCount <= 1) return null;

  return (
    <nav aria-label="Pagination" className={cn("flex flex-wrap items-center justify-between gap-3", className)}>
      <p aria-live="polite" className="font-ui text-small text-text-muted [font-variant-numeric:tabular-nums]">
        {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
      </p>
      <div className="flex items-center gap-1">
        <IconButton
          icon="chevron-left"
          label="Previous page"
          size="icon-sm"
          disabled={page === 1}
          onClick={() => onPageChange(page - 1)}
        />
        {pageItems(page, pageCount).map((item, i) =>
          item === "gap" ? (
            <span key={`gap-${i}`} aria-hidden="true" className="w-9 text-center font-ui text-small text-text-faint">
              …
            </span>
          ) : (
            <Button
              key={item}
              variant={item === page ? "primary" : "ghost"}
              size="icon-sm"
              aria-label={`Page ${item}`}
              aria-current={item === page ? "page" : undefined}
              onClick={() => onPageChange(item)}
            >
              {item}
            </Button>
          ),
        )}
        <IconButton
          icon="chevron-right"
          label="Next page"
          size="icon-sm"
          disabled={page === pageCount}
          onClick={() => onPageChange(page + 1)}
        />
      </div>
    </nav>
  );
}
