import { ScreenLoading, LoadingSectionHeader, LoadingRows, LoadingCards } from "@/components/ui/screen-loading";

// Matches purchase-detail-view.tsx: the invoice, the checkout's facts, then
// the items it bought.
export default function Loading() {
  return (
    <ScreenLoading title="Purchase" backHref="/purchases">
      <LoadingCards count={1} />
      <LoadingSectionHeader />
      <LoadingRows count={4} avatar="none" />
      <LoadingSectionHeader />
      <LoadingRows count={3} avatar="none" />
    </ScreenLoading>
  );
}
