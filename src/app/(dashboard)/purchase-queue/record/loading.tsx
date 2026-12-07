import { ScreenLoading, LoadingSectionHeader, LoadingRows, LoadingFields } from "@/components/ui/screen-loading";

// Matches record-purchase-view.tsx: a product's total stepper and its
// customer lines, then the checkout's own fields.
export default function Loading() {
  return (
    <ScreenLoading title="Record purchase" backHref="/purchase-queue">
      <LoadingRows count={1} />
      <LoadingSectionHeader />
      <LoadingRows count={3} avatar="none" />
      <LoadingSectionHeader />
      <LoadingFields count={3} />
    </ScreenLoading>
  );
}
