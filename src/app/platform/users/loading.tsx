import {
  ScreenLoading,
  WebLoading,
  LoadingSearchToolbar,
  LoadingSegmentedToolbar,
  LoadingRows,
} from "@/components/ui/screen-loading";

// Matches users-view.tsx: search, the role filter, avatar rows.
export default function Loading() {
  return (
    <>
    <WebLoading title="Users" />
    <ScreenLoading className="md:hidden" title="Users" backHref="/platform">
      <LoadingSearchToolbar />
      <LoadingSegmentedToolbar segments={4} />
      <LoadingRows count={8} avatar="circle" />
    </ScreenLoading>
    </>
  );
}
