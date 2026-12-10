/** The page to actually show: `page` forced into range, so a stale `?page=9`
 *  after a filter narrows the list lands on the last page, not an empty one. */
export function clampPage(page: number, total: number, pageSize: number): number {
  return Math.min(Math.max(1, page), Math.max(1, Math.ceil(total / pageSize)));
}

/** Which page buttons to draw: first, last, and the current page with its
 *  neighbours; "gap" stands in for a run of two or more skipped pages. */
export function pageItems(page: number, pageCount: number): (number | "gap")[] {
  const items: (number | "gap")[] = [];
  let previous = 0;
  for (let n = 1; n <= pageCount; n++) {
    if (n !== 1 && n !== pageCount && Math.abs(n - page) > 1) continue;
    if (n - previous === 2) items.push(n - 1);
    else if (n - previous > 2) items.push("gap");
    items.push(n);
    previous = n;
  }
  return items;
}
