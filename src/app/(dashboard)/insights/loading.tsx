import { ScreenLoading, LoadingSegmentedToolbar, LoadingStatTiles, LoadingSectionHeader, LoadingRows } from "@/components/ui/screen-loading";

// Matches insights/page.tsx: range toggle, two rows of stat tiles, then the
// Pipeline / Top products sections, approximated as rows.
export default function Loading() {
  return (
    <ScreenLoading title="Insights" brand>
      <LoadingSegmentedToolbar segments={2} />
      <LoadingStatTiles count={2} />
      <LoadingStatTiles count={2} />
      <LoadingSectionHeader />
      <LoadingRows count={5} avatar="none" />
    </ScreenLoading>
  );
}
