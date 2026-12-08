/**
 * Combination pricing — pure helpers shared by the server (saving a Product,
 * snapshotting an Order Item's price) and the client (the product form's
 * Prices screen, the order wizard). No database or framework imports.
 *
 * A Combination is one Option from each of a Product's Modifiers. Only the
 * exceptions are stored (product_combinations): a Combination with no row
 * sells at the Product's base price. See docs/adr/0012-combination-pricing.md.
 */

export interface CombinationOverride {
  /** Null = the base price. */
  price: string | null;
  isSold: boolean;
}

/** The stable identity of a Combination: its Option ids, sorted and joined.
 *  The only place this string is built — the unique index on
 *  product_combinations depends on every writer agreeing on it. */
export function combinationKey(optionIds: readonly string[]): string {
  return [...optionIds].sort().join(",");
}

/** What a Combination sells for and whether it's offered at all. */
export function resolveCombination(
  basePrice: string | null,
  overrides: ReadonlyMap<string, CombinationOverride> | undefined,
  optionIds: readonly string[],
): { price: string | null; isSold: boolean } {
  const override = overrides?.get(combinationKey(optionIds));
  return { price: override?.price ?? basePrice, isSold: override?.isSold ?? true };
}

/** Every Combination of the given lists, first list varying slowest — so a
 *  Colour × Size table reads Black M, Black L, …, White M, …. One empty
 *  combination when there are no lists (a Simple product). */
export function cartesian<T>(lists: readonly (readonly T[])[]): T[][] {
  return lists.reduce<T[][]>((acc, list) => acc.flatMap((prefix) => list.map((item) => [...prefix, item])), [[]]);
}

/** Lowest and highest price across the sold Combinations, or null when none
 *  has a price. Equal ends mean one price. */
export function priceRange(
  basePrice: string | null,
  overrides: ReadonlyMap<string, CombinationOverride> | undefined,
  optionIdLists: readonly (readonly string[])[],
): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const combo of cartesian(optionIdLists)) {
    const { price, isSold } = resolveCombination(basePrice, overrides, combo);
    if (!isSold || price == null) continue;
    const n = Number(price);
    if (n < min) min = n;
    if (n > max) max = n;
  }
  return min === Infinity ? null : { min, max };
}

/** "15,000 MMK" or "15,000–17,000 MMK"; undefined when nothing is priced. */
export function formatPriceRange(range: { min: number; max: number } | null): string | undefined {
  if (!range) return undefined;
  if (range.min === range.max) return `${range.min.toLocaleString()} MMK`;
  return `${range.min.toLocaleString()}–${range.max.toLocaleString()} MMK`;
}

/** Guard for the Prices screen: past this a product is better split into
 *  several, and the table stops being usable on a phone. */
export const MAX_COMBINATIONS = 200;

/** The Option ids a picker's selection resolves to, one per Modifier in the
 *  Product's order — or null while it doesn't name an Option of this Product
 *  for every Modifier.
 *
 *  `selection` maps Modifier id → chosen value. Modifiers are global and a
 *  Product attaches only some of each one's Options, so a value chosen for
 *  one Product (Colour: Red) can be absent from another that shares the
 *  Modifier (Colour: Black, White). That is "not chosen", never a throw —
 *  it once crashed the order wizard. */
export function selectedOptionIds(
  groups: readonly { id: string; options: readonly { id: string; value: string }[] }[],
  selection: Readonly<Record<string, string | undefined>>,
): string[] | null {
  const ids: string[] = [];
  for (const group of groups) {
    const option = group.options.find((o) => o.value === selection[group.id]);
    if (!option) return null;
    ids.push(option.id);
  }
  return ids;
}
