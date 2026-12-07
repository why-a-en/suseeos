"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { dismissSetup } from "@/lib/store-setup";

/** The ✕ on Home's "Set up your store" card. */
export async function dismissSetupAction(): Promise<void> {
  const user = await requireAdmin();
  await dismissSetup(user.organizationId);
  revalidatePath("/home");
}
