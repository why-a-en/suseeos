import {
  ScreenLoading,
  LoadingHeadline,
  LoadingStatStrip,
  LoadingSectionHeader,
  LoadingCards,
} from "@/components/ui/screen-loading";

// Matches platform/page.tsx: greeting, the stat strip, then the
// Needs-attention panel's card shape — close enough to read as the operator
// Home the instant it appears.
export default function Loading() {
  return (
    <ScreenLoading title="Platform" brand>
      <LoadingHeadline />
      <LoadingStatStrip />
      <LoadingSectionHeader />
      <LoadingCards count={2} />
    </ScreenLoading>
  );
}
