import { ScreenLoading, LoadingLabelRow } from "@/components/ui/screen-loading";

// Same three-field form as /customers/new, prefilled.
export default function Loading() {
  return (
    <ScreenLoading title="Customer" backHref="/customers">
      <LoadingLabelRow />
      <LoadingLabelRow />
      <LoadingLabelRow />
    </ScreenLoading>
  );
}
