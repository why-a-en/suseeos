"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { ServiceError, type ServiceContext } from "@/services/types";
import { canWorkParcels, cancelRest, markPacked, markReceived, sendPackedItems } from "@/services/parcels";

// Parcels' writes. Each returns `{ error }` for a broken rule, since
// production Server Actions mask a thrown message. Only Support Agents and
// Admins work Parcels; a Supplier buys, they don't receive, pack or send.

type Result<T> = T | { error: string };

async function parcelsWrite<T>(run: (ctx: ServiceContext) => Promise<T>, orderId?: string): Promise<Result<T>> {
  const user = await requireUser();
  if (!canWorkParcels(user.role)) return { error: "Only Support or an Admin can work Parcels." };
  let value: T;
  try {
    value = await withCurrentOrganization(run);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/parcels");
  revalidatePath("/purchase-queue");
  if (orderId) revalidatePath(`/orders/${orderId}`);
  return value;
}

/** "Mark received": Purchased → Received. */
export async function markReceivedAction(orderItemId: string): Promise<Result<{ ok: true }>> {
  return parcelsWrite(async (ctx) => {
    await markReceived(ctx, { orderItemId });
    return { ok: true as const };
  });
}

/** "Mark packed": Received → Packed. */
export async function markPackedAction(orderItemId: string): Promise<Result<{ ok: true }>> {
  return parcelsWrite(async (ctx) => {
    await markPacked(ctx, { orderItemId });
    return { ok: true as const };
  });
}

// Sending is per Order, not per item — a customer receives a parcel, not a
// line (docs/adr/0009-partial-purchase-and-order-level-send.md).

/** "Send order" / "Send what's here": completes every packed item. */
export async function sendPackedItemsAction(orderId: string): Promise<Result<{ count: number }>> {
  return parcelsWrite(async (ctx) => ({ count: await sendPackedItems(ctx, { orderId }) }), orderId);
}

/** "Cancel the rest": cancels every item not packed yet. */
export async function cancelRestAction(orderId: string): Promise<Result<{ count: number }>> {
  return parcelsWrite(async (ctx) => ({ count: await cancelRest(ctx, { orderId }) }), orderId);
}
