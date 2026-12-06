import { ScreenLoading, LoadingCards, LoadingSectionHeader, LoadingRows } from "@/components/ui/screen-loading";

// Matches store-detail-view.tsx: the identity card, then member rows.
export default function Loading() {
  return (
    <ScreenLoading title="Store" backHref="/platform/stores">
      <div className="pt-4" />
      <LoadingCards count={1} />
      <LoadingSectionHeader />
      <LoadingRows count={4} avatar="circle" />
    </ScreenLoading>
  );
}
