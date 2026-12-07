import { ScreenLoading, LoadingStatTiles, LoadingSearchToolbar, LoadingRows } from "@/components/ui/screen-loading";

// Matches purchase-queue-view.tsx: 2 stat tiles, a search toolbar, then the
// full-bleed product rows (photo, name, what to pick, count).
export default function Loading() {
  return (
    <ScreenLoading title="To purchase" brand>
      <LoadingStatTiles count={2} gap="gap-2" />
      <LoadingSearchToolbar />
      <LoadingRows count={7} avatar="square" />
    </ScreenLoading>
  );
}
