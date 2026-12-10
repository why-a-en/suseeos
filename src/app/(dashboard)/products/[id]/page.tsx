import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { isUuid } from "@/lib/uuid";
import { productImages, products } from "@/db/schema";
import { cartesian, combinationKey, formatPriceRange, priceRange, resolveCombination } from "@/lib/combinations";
import { loadCombinationOverrides, loadModifierGroups, loadProductTags, loadSourceLinks } from "@/services/products";
import { ProductDetailView, type PriceException } from "./product-detail-view";

/** A product's own page is a read-only readout — what it looks like, what it
 *  costs, what can be picked, where it's bought. Editing is a pushed screen
 *  (/products/[id]/edit) behind the TopBar's Edit, so browsing a product can
 *  never change it by accident. */
export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const data = await withCurrentOrganization(async ({ organizationId, tx }) => {
    const [product] = await tx
      .select({
        id: products.id,
        name: products.name,
        description: products.description,
        price: products.price,
        status: products.status,
      })
      .from(products)
      .where(and(eq(products.id, id), eq(products.organizationId, organizationId)))
      .limit(1);
    if (!product) return null;

    const [images, groups, links, overrides, tags] = await Promise.all([
      tx
        .select({ url: productImages.url })
        .from(productImages)
        .where(eq(productImages.productId, id))
        .orderBy(asc(productImages.sortOrder)),
      loadModifierGroups(tx, [id]).then((m) => m.get(id) ?? []),
      loadSourceLinks(tx, [id]).then((m) => m.get(id) ?? []),
      loadCombinationOverrides(tx, [id]).then((m) => m.get(id)),
      loadProductTags(tx, [id]).then((m) => m.get(id) ?? []),
    ]);
    return { product, images: images.map((i) => i.url), groups, links, overrides, tags };
  });
  if (!data) notFound();
  const { product, images, groups, links, overrides, tags } = data;

  // Only the Combinations that depart from the base price are worth listing
  // — the rest are summed up in the count.
  const combos = groups.length ? cartesian(groups.map((g) => g.options)) : [];
  const exceptions: PriceException[] = [];
  for (const combo of combos) {
    const ids = combo.map((o) => o.id);
    if (!overrides?.has(combinationKey(ids))) continue;
    const { price, isSold } = resolveCombination(product.price, overrides, ids);
    exceptions.push({ label: combo.map((o) => o.value).join(" · "), price: isSold ? price : null });
  }

  return (
    <ProductDetailView
      product={{
        id: product.id,
        name: product.name,
        description: product.description,
        archived: product.status === "archived",
        priceLabel:
          formatPriceRange(priceRange(product.price, overrides, groups.map((g) => g.options.map((o) => o.id)))) ?? "No price",
        basePrice: product.price,
      }}
      images={images}
      tags={tags}
      modifiers={groups.map((g) => ({ id: g.id, name: g.name, options: g.options.map((o) => o.value) }))}
      combinationCount={combos.length}
      exceptions={exceptions}
      sourceLinks={links}
      canEdit={user.role !== "supplier"}
    />
  );
}
