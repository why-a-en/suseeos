import {
  ScreenLoading,
  WebLoading,
  LoadingHeadline,
  LoadingSectionHeader,
  LoadingCards,
} from "@/components/ui/screen-loading";

// Matches platform/page.tsx: greeting, then the
// Needs-attention panel's card shape — close enough to read as the operator
// Home the instant it appears.
export default function Loading() {
  return (
    <>
    <WebLoading />
    <ScreenLoading className="md:hidden" title="Platform" brand>
      <LoadingHeadline />
      <LoadingSectionHeader />
      <LoadingCards count={2} />
    </ScreenLoading>
    </>
  );
}
