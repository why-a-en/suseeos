import { ScreenLoading, LoadingHero } from "@/components/ui/screen-loading";

// The product's read-only page: photo, name and price, description. The
// name is the title once loaded, so the bar reads "Product" until then.
export default function Loading() {
  return (
    <ScreenLoading title="Product" backHref="/products">
      <LoadingHero />
    </ScreenLoading>
  );
}
