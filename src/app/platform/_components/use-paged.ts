"use client";

import { parseAsInteger, useQueryState } from "nuqs";
import { clampPage } from "@/lib/pagination";

const PAGE_SIZE = 20;

/** One page of a list already in memory, with props ready for <Pagination>.
 *  The page lives in the URL (`?page=`), so coming back from a record lands
 *  on the page you left. Call `reset` when a search or filter changes. */
export function usePaged<T>(items: T[]) {
  const [requested, setPage] = useQueryState("page", parseAsInteger.withDefault(1));
  const page = clampPage(requested, items.length, PAGE_SIZE);
  return {
    rows: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    pagination: { page, pageSize: PAGE_SIZE, total: items.length, onPageChange: (next: number) => void setPage(next) },
    reset: () => void setPage(null),
  };
}
