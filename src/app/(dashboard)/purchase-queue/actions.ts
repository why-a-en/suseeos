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
import { markUnsourced, undoUnsourced, type UnsourcedLine, type UnsourcedReason } from "@/services/sourcing";

function revalidateSourcing() {
  revalidatePath("/purchase-queue");
  revalidatePath("/unsourced", "layout");
  revalidatePath("/home");
  revalidatePath("/orders", "layout");
  revalidatePath("/parcels", "layout");
}

/**
 * The buy sheet's "Can't source": hands the chosen lines to Support as
 * Unsourced, with the Supplier's reason and note
 * (docs/adr/0013-unsourced-and-buy-sheet.md). Nothing is cancelled —
 * Support decides that with the customer.
 */
export async function markUnsourcedAction(
  lines: UnsourcedLine[],
  reason: UnsourcedReason,
  note: string,
): Promise<{ units: number; orderItemIds: string[] } | { error: string }> {
  const user = await requireUser();
  if (user.role === "support_agent") return { error: "Only a Supplier or an Admin can hand items over." };
  try {
    const handed = await withCurrentOrganization((ctx) => markUnsourced(ctx, { lines, reason, note }));
    revalidateSourcing();
    return handed;
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
}

/** "Undo" on the toast after markUnsourcedAction. */
export async function undoUnsourcedAction(orderItemIds: string[]): Promise<{ ok: true } | { error: string }> {
  await requireUser();
  try {
    await withCurrentOrganization((ctx) => undoUnsourced(ctx, { orderItemIds }));
    revalidateSourcing();
    return { ok: true };
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
}

/**
 * The record step's submit: what the Supplier actually bought, line by
 * line across every Product in the checkout, what happens to whatever they
 * couldn't, and the checkout itself (total, day, invoice). Lines bought in
 * part are split, the rest kept To buy or handed to Support as Unsourced — see recordPurchase in src/services/purchasing.ts,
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
  if (result.unsourced > 0) {
    revalidatePath("/unsourced");
    revalidatePath("/home");
  }
  return { result };
}
