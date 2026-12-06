import { ScreenLoading, LoadingFields } from "@/components/ui/screen-loading";

// Name, description, price, images, source URL.
export default function Loading() {
  return (
    <ScreenLoading title="Add a product" backHref="/products">
      <LoadingFields count={5} />
    </ScreenLoading>
  );
}
