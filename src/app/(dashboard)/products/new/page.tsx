import { withCurrentOrganization } from "@/lib/tenancy";
import { ProductForm } from "../form/product-form";
import { loadStoreModifiers } from "../form/load";

// One screen: photos, name, Simple or With modifiers, then details. The
// store's existing Modifiers are offered in a picker rather than retyped
// (see ProductForm and docs/adr/0011-combination-pricing.md).
export default async function NewProductPage() {
  const storeModifiers = await withCurrentOrganization(({ organizationId, tx }) => loadStoreModifiers(tx, organizationId));
  return <ProductForm title="New product" storeModifiers={storeModifiers} />;
}
