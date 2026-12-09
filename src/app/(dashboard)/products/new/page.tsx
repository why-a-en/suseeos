import { withCurrentOrganization } from "@/lib/tenancy";
import { ProductForm } from "../form/product-form";
import { loadStoreModifiers } from "../form/load";
import { loadStoreTags } from "@/services/products";

// One screen: photos, name, Simple or With modifiers, then details. The
// store's existing Modifiers are offered in a picker rather than retyped
// (see ProductForm and docs/adr/0012-combination-pricing.md).
export default async function NewProductPage() {
  const { storeModifiers, storeTags } = await withCurrentOrganization(async ({ organizationId, tx }) => ({
    storeModifiers: await loadStoreModifiers(tx, organizationId),
    storeTags: await loadStoreTags(tx, organizationId),
  }));
  return <ProductForm title="New product" storeModifiers={storeModifiers} storeTags={storeTags} />;
}
