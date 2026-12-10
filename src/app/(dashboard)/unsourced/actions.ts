"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { cancelUnsourced, retryUnsourced } from "@/services/sourcing";
import { ServiceError } from "@/services/types";

// Decisions on an Unsourced item (docs/adr/0013-unsourced-and-buy-sheet.md).
// Any role in the Store can make them
// (docs/adr/0014-suppliers-decide-unsourced.md).

async function decide(run: Parameters<typeof withCurrentOrganization>[0]): Promise<{ ok: true } | { error: string }> {
  await requireUser();
  try {
    await withCurrentOrganization(run);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/unsourced", "layout");
  revalidatePath("/purchase-queue");
  revalidatePath("/home");
  revalidatePath("/orders", "layout");
  revalidatePath("/parcels", "layout");
  return { ok: true };
}

/** "Try again": back to the Purchase Queue, with a note for the Supplier. */
export async function retryUnsourcedAction(orderItemId: string, note: string) {
  return decide((ctx) => retryUnsourced(ctx, { orderItemId, note }));
}

/** "Cancel item": the customer's been told; final. */
export async function cancelUnsourcedAction(orderItemId: string) {
  return decide((ctx) => cancelUnsourced(ctx, { orderItemId }));
}
