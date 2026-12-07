import { requirePlatformUser } from "@/lib/auth";
import { listStores } from "@/services/platform";
import { StoresView } from "./stores-view";

export default async function StoresPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string }>;
}) {
  await requirePlatformUser();
  const [stores, params] = await Promise.all([listStores(), searchParams]);

  // `?new=1` is Home's "New Store" shortcut — land with the sheet open.
  return <StoresView stores={stores} startCreating={params.new === "1"} />;
}
