import {
  ScreenLoading,
  WebLoading,
  LoadingSearchToolbar,
  LoadingSegmentedToolbar,
  LoadingRows,
} from "@/components/ui/screen-loading";

// Matches stores-view.tsx: search, the status filter, monogram rows.
export default function Loading() {
  return (
    <>
    <WebLoading title="Stores" />
    <ScreenLoading className="md:hidden" title="Stores" backHref="/platform">
      <LoadingSearchToolbar />
      <LoadingSegmentedToolbar segments={3} />
      <LoadingRows count={8} avatar="square" />
    </ScreenLoading>
    </>
  );
}
