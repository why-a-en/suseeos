import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { getStoreSetup } from "@/lib/store-setup";
import { organizations } from "@/db/schema";
import { Toaster } from "@/components/ui/sonner";
import { WelcomeFlow } from "./welcome-flow";

/**
 * First-run setup for an Admin who has just accepted their invitation
 * (invite/accept/actions.ts sends them here). Outside the (dashboard) group
 * on purpose: no tab bar — it's a short guided flow with one way forward
 * and a Skip, not a place to wander off from mid-step.
 *
 * Shown once, by that redirect alone — nothing records that it was seen.
 * Whatever gets skipped is picked up by the "Set up your store" card on
 * Home, which tracks the same two steps from real data (lib/store-setup.ts).
 */
export default async function WelcomePage() {
  const user = await requireAdmin();
  if (user.mustChangePassword && !user.impersonatedBy) redirect("/change-password");

  const { storeName, setup } = await withCurrentOrganization(async (ctx) => {
    const [org] = await ctx.tx
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, ctx.organizationId))
      .limit(1);
    return { storeName: org?.name ?? "your store", setup: await getStoreSetup(ctx) };
  });

  return (
    <div className="mx-auto flex min-h-full w-full max-w-(--content-max) flex-1 flex-col">
      <WelcomeFlow storeName={storeName} firstName={user.name.split(" ")[0]} setup={setup} />
      <Toaster />
    </div>
  );
}
