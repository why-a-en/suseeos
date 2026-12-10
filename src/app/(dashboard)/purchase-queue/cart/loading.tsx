import { ScreenLoading, LoadingSectionHeader, LoadingRows, LoadingFields } from "@/components/ui/screen-loading";

// Matches cart-view.tsx: the products bought, then the checkout's fields.
export default function Loading() {
  return (
    <ScreenLoading title="Cart" backHref="/purchase-queue">
      <LoadingRows count={3} avatar="square" />
      <LoadingSectionHeader />
      <LoadingFields count={3} />
    </ScreenLoading>
  );
}
