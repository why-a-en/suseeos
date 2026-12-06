"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { withCurrentOrganization } from "@/lib/tenancy";
import { orderItems } from "@/db/schema";
import { ServiceError } from "@/services/types";
import { cancelRest, sendPackedItems } from "@/services/parcels";

async function advance(
  orderItemId: string,
  from: "purchased" | "received",
  to: "received" | "packed",
  timestampColumn: "receivedAt" | "packedAt",
) {
  await withCurrentOrganization(async ({ organizationId, tx }) => {
    await tx
      .update(orderItems)
      .set({ status: to, [timestampColumn]: new Date() })
      .where(
        and(
          eq(orderItems.id, orderItemId),
          eq(orderItems.organizationId, organizationId),
          eq(orderItems.status, from),
        ),
      );
  });
  revalidatePath("/parcels");
  revalidatePath("/purchase-queue");
}

export async function markReceivedAction(orderItemId: string) {
  await advance(orderItemId, "purchased", "received", "receivedAt");
}

export async function markPackedAction(orderItemId: string) {
  await advance(orderItemId, "received", "packed", "packedAt");
}

// Sending is per Order, not per item — a customer receives a parcel, not a
// line (docs/adr/0009-partial-purchase-and-order-level-send.md). Both return
// `{ error }` for a broken rule, since production Server Actions mask a
// thrown message.

type Result = { count: number } | { error: string };

async function orderAction(orderId: string, fn: typeof sendPackedItems): Promise<Result> {
  let count: number;
  try {
    count = await withCurrentOrganization((ctx) => fn(ctx, { orderId }));
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/parcels");
  revalidatePath("/purchase-queue");
  revalidatePath(`/orders/${orderId}`);
  return { count };
}

/** "Send order" / "Send what's here": completes every packed item. */
export async function sendPackedItemsAction(orderId: string): Promise<Result> {
  return orderAction(orderId, sendPackedItems);
}

/** "Cancel the rest": cancels every item not packed yet. */
export async function cancelRestAction(orderId: string): Promise<Result> {
  return orderAction(orderId, cancelRest);
}
