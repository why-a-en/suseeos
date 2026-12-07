"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { ServiceError } from "@/services/types";
import {
  recordPurchase,
  type PurchaseDetails,
  type PurchaseLine,
  type PurchaseResult,
  type Shortfall,
} from "@/services/purchasing";

/**
 * The record step's submit: what the Supplier actually bought, line by
 * line across every Product in the checkout, what happens to whatever they
 * couldn't, and the checkout itself (total, day, platform, invoice). Lines
 * bought in part are split, the rest kept To buy or cancelled as can't
 * source — see recordPurchase in src/services/purchasing.ts,
 * docs/adr/0009-partial-purchase-and-order-level-send.md and
 * docs/adr/0011-purchase-records.md.
 *
 * A broken rule comes back as `{ error }` rather than a throw: production
 * Server Actions replace a thrown message with a generic one, and "someone
 * already updated these, refresh" is the message the Supplier needs.
 */
export async function recordPurchaseAction(
  lines: PurchaseLine[],
  shortfall: Shortfall,
  details: PurchaseDetails | null,
): Promise<{ result: PurchaseResult } | { error: string }> {
  // Buying is the Supplier's job, and an Admin's (a superset). Hiding the
  // queue from Support isn't access control on its own.
  const user = await requireUser();
  if (user.role === "support_agent") return { error: "Only a Supplier or an Admin can record purchases." };

  let result: PurchaseResult;
  try {
    result = await withCurrentOrganization((ctx) => recordPurchase(ctx, { lines, shortfall, details }));
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }

  revalidatePath("/purchase-queue");
  revalidatePath("/parcels");
  if (result.purchaseId) revalidatePath("/purchases");
  if (result.cancelled > 0) revalidatePath("/unsourced");
  return { result };
}
