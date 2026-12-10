import { ScreenLoading, LoadingStatStrip, LoadingSearchToolbar, LoadingRows } from "@/components/ui/screen-loading";

// Matches purchase-queue-view.tsx: the stat strip, a search toolbar, then the
// full-bleed product rows (photo, name, what to pick, count).
export default function Loading() {
  return (
    <ScreenLoading title="To purchase" brand>
      <LoadingStatStrip />
      <LoadingSearchToolbar />
      <LoadingRows count={7} avatar="square" />
    </ScreenLoading>
  );
}
