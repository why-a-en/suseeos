import { ScreenLoading, LoadingSectionHeader, LoadingLabelRow, LoadingRows } from "@/components/ui/screen-loading";

// A pushed record, not the Orders log: back arrow, the status chip, the
// Phone/Address readout, then the item lines. The order number and customer
// name aren't known until the data lands, so the bar reads "Order" until
// then rather than guessing.
export default function Loading() {
  return (
    <ScreenLoading title="Order" backHref="/orders">
      <LoadingSectionHeader />
      <LoadingLabelRow />
      <LoadingLabelRow />
      <LoadingSectionHeader />
      <LoadingRows count={3} avatar="none" />
    </ScreenLoading>
  );
}
