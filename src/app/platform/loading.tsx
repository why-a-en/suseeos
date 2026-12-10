import {
  ScreenLoading,
  WebLoading,
  LoadingHeadline,
  LoadingStatTiles,
  LoadingSectionHeader,
  LoadingCards,
} from "@/components/ui/screen-loading";

// Matches platform/page.tsx: greeting, 2 stat tiles, then the
// Needs-attention panel's card shape — close enough to read as the operator
// Home the instant it appears.
export default function Loading() {
  return (
    <>
    <WebLoading />
    <ScreenLoading className="md:hidden" title="Platform" brand>
      <LoadingHeadline />
      <LoadingStatTiles count={2} />
      <LoadingSectionHeader />
      <LoadingCards count={2} />
    </ScreenLoading>
    </>
  );
}
