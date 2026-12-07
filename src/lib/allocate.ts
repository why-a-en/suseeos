/**
 * Splits `bought` across lines oldest-first: each line is filled completely
 * before the next gets any. What the Purchase Queue's confirm step pre-fills
 * when the Supplier changes the total; they can still move units between
 * lines by hand afterwards. `quantities` must already be oldest-first.
 */
export function allocateOldestFirst(quantities: number[], bought: number): number[] {
  let left = Math.max(0, bought);
  return quantities.map((q) => {
    const take = Math.min(q, left);
    left -= take;
    return take;
  });
}
