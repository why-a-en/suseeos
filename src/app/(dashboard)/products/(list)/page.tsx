import { asc, eq, inArray } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { products, productImages } from "@/db/schema";
import { formatPriceRange, priceRange } from "@/lib/combinations";
import { loadCombinationOverrides, loadModifierGroups, loadProductTags, loadSourceLinks } from "@/services/products";
import { ToastFromQuery } from "@/components/toast-from-query";
import { ProductsView, type ProductRowData } from "../products-view";

export default async function ProductsPage() {
  const user = await requireUser();

  const catalog = await withCurrentOrganization(async ({ organizationId, tx }) => {
    const rows = await tx
      .select({ id: products.id, name: products.name, price: products.price, status: products.status })
      .from(products)
      .where(eq(products.organizationId, organizationId))
      .orderBy(asc(products.name));

    const productIds = rows.map((r) => r.id);
    const [images, groups, links, overrides, tags] = await Promise.all([
      productIds.length === 0
        ? []
        : tx
            .select({ productId: productImages.productId, url: productImages.url })
            .from(productImages)
            .where(inArray(productImages.productId, productIds))
            .orderBy(asc(productImages.sortOrder)),
      loadModifierGroups(tx, productIds),
      loadSourceLinks(tx, productIds),
      loadCombinationOverrides(tx, productIds),
      loadProductTags(tx, productIds),
    ]);

    const imageByProduct = new Map<string, string>();
    for (const img of images) if (!imageByProduct.has(img.productId)) imageByProduct.set(img.productId, img.url);

    return rows.map((r): ProductRowData => {
      const productGroups = groups.get(r.id) ?? [];
      return {
        id: r.id,
        name: r.name,
        // A range when Combinations are priced differently ("15,000–17,000 MMK").
        priceLabel: formatPriceRange(
          priceRange(r.price, overrides.get(r.id), productGroups.map((g) => g.options.map((o) => o.id))),
        ),
        sourceUrl: links.get(r.id)?.[0]?.url ?? null,
        archived: r.status === "archived",
        image: imageByProduct.get(r.id),
        modifiers: productGroups.map((g) => g.name),
        tags: tags.get(r.id) ?? [],
      };
    });
  });

  return (
    <>
      {/* saveProductAction lands a new product back here, not on its page. */}
      <ToastFromQuery param="created" message="Product created." />
      <ProductsView products={catalog} canCreate={user.role !== "supplier"} />
    </>
  );
}
