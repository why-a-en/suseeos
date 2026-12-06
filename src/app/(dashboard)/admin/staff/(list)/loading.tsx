import { ScreenLoading, LoadingSegmentedToolbar, LoadingRows } from "@/components/ui/screen-loading";

// Matches staff-view.tsx: Active/Suspended/Invited segments, then name +
// email rows with no leading avatar. Lives in the (list) group so it covers
// this list only, not the member page or Add staff beside it.
export default function Loading() {
  return (
    <ScreenLoading title="Staff" backHref="/home">
      <LoadingSegmentedToolbar segments={3} />
      <LoadingRows avatar="none" />
    </ScreenLoading>
  );
}
