import { eq } from "drizzle-orm";
import { orderItemModifiers, orderItems } from "@/db/schema";
import type { ServiceContext } from "./types";

type Line = Pick<typeof orderItems.$inferSelect, "id" | "orderId" | "productId" | "unitPrice" | "createdAt" | "retryNote">;

/**
 * Adds a new row for `quantity` units taken off an Order Item (ADR-0009):
 * same Order, Product, Modifier Options, price (it isn't a new sale) and
 * createdAt (it keeps its place in oldest-first order), pointing back with
 * split_from_id. The caller reduces the original row itself, since what
 * else happens to it differs. Returns the new row's id.
 */
export async function splitOff(
  ctx: ServiceContext,
  line: Line,
  quantity: number,
  fields: Partial<typeof orderItems.$inferInsert>,
): Promise<string> {
  const [added] = await ctx.tx
    .insert(orderItems)
    .values({
      organizationId: ctx.organizationId,
      orderId: line.orderId,
      productId: line.productId,
      quantity,
      unitPrice: line.unitPrice,
      createdAt: line.createdAt,
      retryNote: line.retryNote,
      splitFromId: line.id,
      ...fields,
    })
    .returning({ id: orderItems.id });

  const options = await ctx.tx
    .select({ modifierOptionId: orderItemModifiers.modifierOptionId })
    .from(orderItemModifiers)
    .where(eq(orderItemModifiers.orderItemId, line.id));
  if (options.length) {
    await ctx.tx.insert(orderItemModifiers).values(
      options.map((o) => ({
        organizationId: ctx.organizationId,
        orderItemId: added.id,
        modifierOptionId: o.modifierOptionId,
      })),
    );
  }
  return added.id;
}
