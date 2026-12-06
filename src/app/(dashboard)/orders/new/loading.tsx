import { ScreenLoading, LoadingSearchToolbar, LoadingRows } from "@/components/ui/screen-loading";

// The wizard opens on its Customer step: same title/eyebrow, then the
// "Name or phone" search over a list of customer rows (initials avatars).
export default function Loading() {
  return (
    <ScreenLoading title="New order" eyebrow="Customer" backHref="/orders">
      <LoadingSearchToolbar />
      <LoadingRows avatar="circle" />
    </ScreenLoading>
  );
}
