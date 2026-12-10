import { ScreenLoading, LoadingHeadline, LoadingStatDial, LoadingMenuGrid } from "@/components/ui/screen-loading";

// Matches home/page.tsx: the greeting line, the stat dial, then the
// Menu grid. Skips the optional panels around it — they only
// render for some roles, and this is close enough to read as "Home" the
// instant it appears.
export default function Loading() {
  return (
    <ScreenLoading title="Home" brand>
      <LoadingHeadline />
      <LoadingStatDial />
      <LoadingMenuGrid count={4} />
    </ScreenLoading>
  );
}
