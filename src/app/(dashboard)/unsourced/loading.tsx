import { ScreenLoading, LoadingRows, LoadingSegmentedToolbar } from "@/components/ui/screen-loading";

// Matches unsourced/page.tsx: the two tabs, then product rows.
export default function Loading() {
  return (
    <ScreenLoading title="Unsourced" backHref="/home">
      <LoadingSegmentedToolbar segments={2} />
      <LoadingRows avatar="square" />
    </ScreenLoading>
  );
}
