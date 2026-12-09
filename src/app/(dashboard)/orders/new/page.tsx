import { notFound, redirect } from "next/navigation";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { isUuid } from "@/lib/uuid";
import { orders, orderItems, orderItemModifiers, customers, products, productImages, modifierOptions } from "@/db/schema";
import { loadCombinationOverrides, loadModifierGroups, loadSourceLinks } from "@/services/products";
import { NewOrderWizard, type WizardProduct, type DraftResume } from "../new-order-wizard";
import { fetchCustomerBrowse } from "../query";

/** The Customer→Items wizard, as its own route (not a Sheet over the Orders
 *  list — see new-order-wizard.tsx's doc comment for why). Fresh order:
 *  `/orders/new`. Resuming a saved draft: `/orders/new?draft=<orderId>` —
 *  orders-view.tsx links straight here instead of holding wizard state
 *  itself. */
export default async function NewOrderPage({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  const user = await requireUser();
  if (user.role === "supplier") redirect("/orders");

  const { draft: draftId } = await searchParams;
  if (draftId !== undefined && !isUuid(draftId)) notFound();

  const data = await withCurrentOrganization(async ({ organizationId, tx }) => {
    const productRows = await tx
      .select({ id: products.id, name: products.name, price: products.price })
      .from(products)
      .where(and(eq(products.organizationId, organizationId), eq(products.status, "active")))
      .orderBy(asc(products.name));

    const activeProductIds = productRows.map((p) => p.id);
    // Every image, not just the primary: the row thumbnail shows the first,
    // and the expanded picker lets the agent page through the rest
    // (ImageViewer) to check they're adding the right variant.
    const imageRows =
      activeProductIds.length === 0
        ? []
        : await tx
            .select({ productId: productImages.productId, url: productImages.url })
            .from(productImages)
            .where(inArray(productImages.productId, activeProductIds))
            .orderBy(asc(productImages.sortOrder));
    const imagesByProduct = new Map<string, string[]>();
    for (const img of imageRows) {
      const list = imagesByProduct.get(img.productId) ?? [];
      list.push(img.url);
      imagesByProduct.set(img.productId, list);
    }

    const [groupsByProduct, linksByProduct, overridesByProduct] = await Promise.all([
      loadModifierGroups(tx, activeProductIds),
      loadSourceLinks(tx, activeProductIds),
      loadCombinationOverrides(tx, activeProductIds),
    ]);

    const wizardProducts: WizardProduct[] = productRows.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.price,
      sourceLinks: linksByProduct.get(p.id) ?? [],
      images: imagesByProduct.get(p.id) ?? [],
      modifierGroups: groupsByProduct.get(p.id) ?? [],
      combinations: Object.fromEntries(overridesByProduct.get(p.id) ?? []),
    }));

    if (!draftId) return { wizardProducts, resume: null as DraftResume | null };

    // A draft is an Order with placed_at still null — resuming one that's
    // already been placed, or belongs to another org (RLS already scopes
    // the query, so it just comes back empty), is a 404, not a silent
    // reset to a fresh wizard.
    const [order] = await tx
      .select({
        id: orders.id,
        customerId: orders.customerId,
        source: orders.source,
        customerName: customers.name,
        customerPhone: customers.phone,
        customerAddress: customers.address,
      })
      .from(orders)
      .innerJoin(customers, eq(customers.id, orders.customerId))
      .where(
        and(
          eq(orders.id, draftId),
          eq(orders.organizationId, organizationId),
          isNull(orders.placedAt),
        ),
      );
    if (!order) return { wizardProducts, resume: undefined };

    // Only still-pending items come back into the wizard — a line the
    // Supplier has already bought is out of the composer's hands, and a
    // save here reconciles by deleting-and-reinserting the pending set
    // (see saveOrder). Non-pending lines stay on the order untouched and
    // are managed from the order detail page.
    const itemRows = await tx
      .select({
        id: orderItems.id,
        productId: orderItems.productId,
        quantity: orderItems.quantity,
        productName: products.name,
        productPrice: products.price,
        unitPrice: orderItems.unitPrice,
      })
      .from(orderItems)
      .innerJoin(products, eq(products.id, orderItems.productId))
      .where(and(eq(orderItems.orderId, order.id), eq(orderItems.status, "to_buy")));

    const itemIds = itemRows.map((r) => r.id);
    const selectionRows =
      itemIds.length === 0
        ? []
        : await tx
            .select({
              orderItemId: orderItemModifiers.orderItemId,
              modifierOptionId: orderItemModifiers.modifierOptionId,
              value: modifierOptions.value,
            })
            .from(orderItemModifiers)
            .innerJoin(modifierOptions, eq(modifierOptions.id, orderItemModifiers.modifierOptionId))
            .where(inArray(orderItemModifiers.orderItemId, itemIds));
    const selectionsByItem = new Map<string, { values: string[]; optionIds: string[] }>();
    for (const s of selectionRows) {
      const entry = selectionsByItem.get(s.orderItemId) ?? { values: [], optionIds: [] };
      entry.values.push(s.value);
      entry.optionIds.push(s.modifierOptionId);
      selectionsByItem.set(s.orderItemId, entry);
    }

    const resume: DraftResume = {
      orderId: order.id,
      customer: { id: order.customerId, name: order.customerName, phone: order.customerPhone, address: order.customerAddress },
      source: order.source,
      items: itemRows.map((r) => ({
        productId: r.productId,
        productName: r.productName,
        // The price recorded when the draft was saved; re-saving prices it
        // afresh (saveOrder), so this is only what the docket shows meanwhile.
        price: r.unitPrice ?? r.productPrice,
        selection: selectionsByItem.get(r.id)?.values ?? [],
        modifierOptionIds: selectionsByItem.get(r.id)?.optionIds ?? [],
        quantity: r.quantity,
      })),
    };
    return { wizardProducts, resume };
  });

  if (data.resume === undefined) notFound();

  // Customers are fetched separately, and only a browse page of them: the
  // picker searches in SQL now (searchCustomersAction), so there is no reason
  // to ship a slab of the customer table to the client and no cap that can
  // silently hide someone from search.
  const { rows: browseCustomers, total: customerTotal } = await fetchCustomerBrowse();

  return (
    <NewOrderWizard
      customers={browseCustomers}
      customerTotal={customerTotal}
      products={data.wizardProducts}
      resume={data.resume}
    />
  );
}
