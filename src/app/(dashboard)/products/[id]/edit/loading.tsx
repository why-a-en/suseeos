import { ScreenLoading, LoadingFields } from "@/components/ui/screen-loading";

// The edit form: photos, name, type, price — field after field.
export default function Loading() {
  return (
    <ScreenLoading title="Edit product" backHref="/products">
      <LoadingFields count={5} />
    </ScreenLoading>
  );
}
