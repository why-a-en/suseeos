"use server";

import { revalidatePath } from "next/cache";
import { withCurrentOrganization } from "@/lib/tenancy";
import { ServiceError } from "@/services/types";
import { recordPurchase, type PurchaseLine, type PurchaseResult, type Shortfall } from "@/services/purchasing";

/**
 * The confirm step's submit: what the Supplier actually bought, line by
 * line, and what happens to whatever they couldn't. Lines bought in part
 * are split, the rest kept Pending or cancelled as can't source — see
 * recordPurchase in src/services/purchasing.ts and
 * docs/adr/0009-partial-purchase-and-order-level-send.md.
 *
 * A broken rule comes back as `{ error }` rather than a throw: production
 * Server Actions replace a thrown message with a generic one, and "someone
 * already updated these, refresh" is the message the Supplier needs.
 */
export async function recordPurchaseAction(
  lines: PurchaseLine[],
  shortfall: Shortfall,
): Promise<{ result: PurchaseResult } | { error: string }> {
  let result: PurchaseResult;
  try {
    result = await withCurrentOrganization((ctx) => recordPurchase(ctx, { lines, shortfall }));
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }

  revalidatePath("/purchase-queue");
  revalidatePath("/parcels");
  if (result.cancelled > 0) revalidatePath("/unsourced");
  return { result };
}
