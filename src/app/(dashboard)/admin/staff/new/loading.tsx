import { ScreenLoading, LoadingFields, LoadingRows } from "@/components/ui/screen-loading";

// The email field, then the role choice (one row per role).
export default function Loading() {
  return (
    <ScreenLoading title="Add staff" eyebrow="Staff" backHref="/admin/staff">
      <LoadingFields count={1} />
      <LoadingRows count={3} avatar="none" />
    </ScreenLoading>
  );
}
