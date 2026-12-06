import { ScreenLoading, LoadingSectionHeader, LoadingRows } from "@/components/ui/screen-loading";

// Matches confirm-purchase-view.tsx: the total stepper, then one row per
// customer line.
export default function Loading() {
  return (
    <ScreenLoading title="Confirm purchase" backHref="/purchase-queue">
      <LoadingRows count={1} />
      <LoadingSectionHeader />
      <LoadingRows count={4} avatar="none" />
    </ScreenLoading>
  );
}
