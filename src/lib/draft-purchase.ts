import { allocateOldestFirst } from "./allocate";

// The Supplier's draft purchase (docs/adr/0014-draft-purchase.md): how many of each
// Order Item they've bought but not yet recorded as a Purchase. Pure logic
// here; where it's kept is use-draft-purchase.ts.

/** Order Item id → how many of it were bought. */
export type DraftPurchase = Record<string, number>;

interface Line {
  orderItemId: string;
  selection?: string;
  qty: number;
}

/** One thing to pick in the shop: a Combination, and every customer's line
 *  asking for it, oldest first. */
export interface CombinationDemand<L extends Line = Line> {
  label: string;
  needed: number;
  lines: L[];
}

/** Where one person's draft for one Store is kept, so a shared phone never
 *  mixes two people's. */
export function draftPurchaseKey(user: { id: string; organizationId: string }): string {
  return `draft-purchase:${user.organizationId}:${user.id}`;
}

/** A Product's lines by Combination, because that is what the Supplier
 *  picks in the shop; who ordered it comes second. `lines` must already be
 *  oldest-first. */
export function byCombination<L extends Line>(lines: L[]): CombinationDemand<L>[] {
  const byLabel = new Map<string, CombinationDemand<L>>();
  for (const line of lines) {
    const label = line.selection || "Any";
    const entry = byLabel.get(label) ?? { label, needed: 0, lines: [] };
    entry.needed += line.qty;
    entry.lines.push(line);
    byLabel.set(label, entry);
  }
  return [...byLabel.values()];
}

/** How many of one line are in the draft, never more than is still wanted:
 *  an order can shrink after its item was added. */
export function boughtOf(draft: DraftPurchase, line: Line): number {
  return Math.min(draft[line.orderItemId] ?? 0, line.qty);
}

export function unitsBought(draft: DraftPurchase, lines: Line[]): number {
  return lines.reduce((n, line) => n + boughtOf(draft, line), 0);
}

/** The draft with `bought` of one Combination, oldest orders filled first.
 *  Zero takes it out. */
export function setBought(draft: DraftPurchase, lines: Line[], bought: number): DraftPurchase {
  const next = { ...draft };
  const shares = allocateOldestFirst(lines.map((l) => l.qty), bought);
  lines.forEach((line, i) => {
    if (shares[i] > 0) next[line.orderItemId] = shares[i];
    else delete next[line.orderItemId];
  });
  return next;
}

/** Reads a stored draft, dropping anything that isn't a whole, positive
 *  count. It comes from the device, so it can be anything. */
export function parseDraft(raw: string | null | undefined): DraftPurchase {
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter((e): e is [string, number] => Number.isInteger(e[1]) && e[1] > 0),
    );
  } catch {
    return {};
  }
}
