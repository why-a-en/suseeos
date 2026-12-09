// Client-side model for ProductForm. Combinations are identified by Modifier
// NAME + Option VALUE here, not by ids, because a Modifier or Option typed
// into the form has no id until it's saved. The server maps them back onto
// ids (saveProduct), matching names the same case-insensitive way.

/** A Modifier the store already has, for the picker. */
export interface StoreModifier {
  id: string;
  name: string;
  options: string[];
  /** How many products use it — the picker's hint for "which Colour". */
  productCount: number;
}

/** A Modifier as it sits on the form. */
export interface FormModifier {
  /** React key; stable across renames. */
  key: string;
  /** Set when it's one of the store's; absent for a brand-new one. */
  modifierId?: string;
  name: string;
  /** Every Option offered on the chip row — the store's, plus any added here. */
  options: string[];
  /** The Options this product uses, in `options` order. */
  selected: string[];
}

/** A Combination's departure from the base price. `price` blank = base. */
export interface FormOverride {
  price: string;
  isSold: boolean;
}

export interface SourceLinkDraft {
  key: string;
  url: string;
  note: string;
}

export interface ProductFormInitial {
  name: string;
  description: string;
  price: string;
  images: { id: string; url: string }[];
  sourceLinks: { url: string; note: string | null }[];
  tags: string[];
  modifiers: Omit<FormModifier, "key">[];
  /** `values` line up with `modifiers`. */
  combinations: { values: string[]; price: string | null; isSold: boolean }[];
}

const lower = (s: string) => s.trim().toLocaleLowerCase();

/** Order-independent identity of one Combination on the form. */
export function overrideKey(modifiers: Pick<FormModifier, "name">[], values: string[]): string {
  return modifiers
    .map((m, i) => `${lower(m.name)}=${lower(values[i] ?? "")}`)
    .sort()
    .join("|");
}

export { linkHost, shortUrl } from "@/lib/source-links";

/** Digits and one dot — what a price field keeps of what was typed. */
export function cleanPriceInput(raw: string): string {
  const stripped = raw.replace(/[^\d.]/g, "");
  const [whole, ...rest] = stripped.split(".");
  return rest.length ? `${whole}.${rest.join("").slice(0, 2)}` : whole;
}

export function formatMmk(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  return `${Number(value).toLocaleString()} MMK`;
}
