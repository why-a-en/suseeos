import { notFound } from "next/navigation";
import { withCurrentOrganization } from "@/lib/tenancy";
import { isUuid } from "@/lib/uuid";
import { ToastFromQuery } from "@/components/toast-from-query";
import { Badge } from "@/components/ui/badge";
import { ProductForm } from "../form/product-form";
import { loadProductForForm, loadStoreModifiers } from "../form/load";
import { ArchiveButton } from "./archive-button";

/** A product's own page is its edit form — the same ProductForm as
 *  /products/new, so the two can't drift — with Archive in the TopBar. */
export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const data = await withCurrentOrganization(async ({ organizationId, tx }) => {
    const storeModifiers = await loadStoreModifiers(tx, organizationId);
    const product = await loadProductForForm(tx, organizationId, id, storeModifiers);
    return product ? { storeModifiers, product } : null;
  });
  if (!data) notFound();
  const { storeModifiers, product } = data;

  return (
    <>
      <ToastFromQuery param="created" message="Product created." />
      <ToastFromQuery param="saved" message="Product saved." />
      <ProductForm
        key={id}
        productId={id}
        title={product.name}
        initial={product.initial}
        storeModifiers={storeModifiers}
        right={<ArchiveButton productId={id} name={product.name} status={product.status} />}
        banner={
          product.status === "archived" ? (
            <div className="px-5 pt-4">
              <Badge tone="quiet">Archived — hidden from new orders</Badge>
            </div>
          ) : null
        }
      />
    </>
  );
}
