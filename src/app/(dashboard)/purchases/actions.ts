"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { buildImageKey, getUploadUrl } from "@/lib/storage";
import { isUuid } from "@/lib/uuid";
import { ServiceError } from "@/services/types";
import { updatePurchase, type PurchaseDetails } from "@/services/purchasing";

async function requirePurchaser() {
  const user = await requireUser();
  if (user.role === "support_agent") throw new ServiceError("Only a Supplier or an Admin can record purchases.");
  return user;
}

/**
 * Signs a direct-to-R2 upload for an invoice photo (src/lib/storage.ts),
 * under the Store's `invoice/` prefix so invoices never mix with catalog
 * photos.
 */
export async function getInvoiceUploadUrlAction(filename: string, contentType: string) {
  const user = await requirePurchaser();
  if (!contentType.startsWith("image/")) throw new ServiceError("An invoice has to be a photo.");
  return getUploadUrl(buildImageKey(user.organizationId, "invoice", filename), contentType);
}

/** Edits a Purchase's details — attaching the invoice once it arrives, or
 *  fixing a typo. Errors come back as `{ error }`, as in recordPurchaseAction. */
export async function updatePurchaseAction(
  purchaseId: string,
  details: PurchaseDetails,
): Promise<{ ok: true } | { error: string }> {
  if (!isUuid(purchaseId)) return { error: "That purchase no longer exists." };
  try {
    await requirePurchaser();
    await withCurrentOrganization((ctx) => updatePurchase(ctx, purchaseId, details));
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/purchases");
  revalidatePath(`/purchases/${purchaseId}`);
  return { ok: true };
}
