import { ScreenLoading, LoadingSectionHeader, LoadingFields } from "@/components/ui/screen-loading";

// The product's edit form: a status chip, then its fields. The name is the
// title once loaded, so the bar reads "Product" until then.
export default function Loading() {
  return (
    <ScreenLoading title="Product" backHref="/products">
      <LoadingSectionHeader />
      <LoadingFields count={4} />
    </ScreenLoading>
  );
}
