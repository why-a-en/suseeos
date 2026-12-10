import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { isUuid } from "@/lib/uuid";
import { Badge } from "@/components/ui/badge";
import { ProductForm } from "../../form/product-form";
import { loadProductForForm, loadStoreModifiers } from "../../form/load";
import { loadStoreTags } from "@/services/products";
import { ArchiveSection } from "./archive-section";

/** Editing a product — the same ProductForm as /products/new, so the two
 *  can't drift. Everything (photos, modifiers, prices, links) waits for the
 *  one Save, which lands back on the product's page. Archive is its own
 *  action at the bottom. */
export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Suppliers read products but don't change them (same rule as the list's
  // New button).
  if (user.role === "supplier") redirect(`/products/${id}`);

  const data = await withCurrentOrganization(async ({ organizationId, tx }) => {
    const storeModifiers = await loadStoreModifiers(tx, organizationId);
    const product = await loadProductForForm(tx, organizationId, id, storeModifiers);
    const storeTags = await loadStoreTags(tx, organizationId);
    return product ? { storeModifiers, storeTags, product } : null;
  });
  if (!data) notFound();
  const { storeModifiers, storeTags, product } = data;
  const archived = product.status === "archived";

  return (
    <ProductForm
      key={id}
      productId={id}
      title="Edit product"
      backHref={`/products/${id}`}
      initial={product.initial}
      storeModifiers={storeModifiers}
      storeTags={storeTags}
      banner={
        archived ? (
          <div className="px-5 pt-4">
            <Badge tone="quiet">Archived — hidden from new orders</Badge>
          </div>
        ) : null
      }
      after={<ArchiveSection productId={id} name={product.name} archived={archived} />}
    />
  );
}
