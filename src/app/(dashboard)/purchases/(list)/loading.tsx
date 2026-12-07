import { ScreenLoading, LoadingSearchToolbar, LoadingRows, LoadingStatTiles } from "@/components/ui/screen-loading";

// Matches purchases-view.tsx: two stat tiles, the search + date toolbar,
// then rows led by the invoice glyph.
export default function Loading() {
  return (
    <ScreenLoading title="Purchases" backHref="/home">
      <LoadingStatTiles gap="gap-2" />
      <LoadingSearchToolbar />
      <LoadingRows />
    </ScreenLoading>
  );
}
