"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db/client";
import { redirect } from "next/navigation";
import { requirePlatformUser, roleLabel } from "@/lib/auth";
import { assertDeliverableEmail, normalizeEmail } from "@/lib/email/address";
import { sendInvitationEmail } from "@/lib/email/send";
import {
  cancelPlatformInvitation,
  createStore,
  deletePlatformUser,
  deleteStore,
  inviteStoreAdmin,
  makeStoreAdmin,
  resendPlatformInvitation,
  revokeStoreAccess,
  setStoreStatus,
} from "@/services/platform";
import { lookupInvitee, type InviteeStatus } from "@/services/invitee";
import { ServiceError } from "@/services/types";

// Thin wrappers — rules live in src/services/platform.ts. requirePlatformUser()
// on every action, not just the page: hiding a link is not access control.

export type PlatformActionResult = { error?: string };

/** The live check's answer: deliverable or not, and if so, what inviting
 *  this address would mean (services/invitee.ts). */
export type AdminEmailCheck = PlatformActionResult & { invitee?: InviteeStatus };

async function checkInvitee(email: string, storeId: string | null): Promise<AdminEmailCheck> {
  await requirePlatformUser();
  const normalized = normalizeEmail(email);
  // Who they are first — a member's or an operator's address can't be
  // invited whatever its domain does, and saying so is more useful.
  const invitee = await lookupInvitee(db, { organizationId: storeId, email: normalized });
  if (invitee.kind === "member" || invitee.kind === "operator") return { invitee };
  try {
    await assertDeliverableEmail(normalized);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  return { invitee };
}

/**
 * Live, as-you-type check behind the New Store sheet's admin-email field
 * (useEmailCheck) — the same checks createStoreAction runs at submit, run
 * early so a typo, a known-bouncing address or an operator's address is
 * caught before "Create Store" is even tappable, not after the Store
 * already exists. The Store doesn't exist yet, so the answer can only be
 * new, existing or operator.
 */
export async function checkAdminEmailAction(email: string): Promise<AdminEmailCheck> {
  return checkInvitee(email, null);
}

/** The same, for the Invite Admin sheet on an existing Store — where the
 *  address may also already be a member, or already invited. */
export async function checkStoreAdminEmailAction(storeId: string, email: string): Promise<AdminEmailCheck> {
  return checkInvitee(email, storeId);
}

/** On success, the address the new Admin's invitation was emailed to. */
export type NewStoreResult = PlatformActionResult & {
  /** So the confirmation sheet can offer "Open Store". */
  storeId?: string;
  slug?: string;
  invitedEmail?: string;
  /** They already have an account — the confirmation says so. */
  hasAccount?: boolean;
};

export async function createStoreAction(
  _prev: NewStoreResult | undefined,
  formData: FormData,
): Promise<NewStoreResult> {
  const platformUser = await requirePlatformUser();

  const storeName = String(formData.get("storeName") ?? "").trim();
  const adminEmail = normalizeEmail(String(formData.get("adminEmail") ?? ""));

  let created: Awaited<ReturnType<typeof createStore>>;
  try {
    // Before we create anything: is this address even deliverable? A bad one
    // here is a hard bounce Resend holds against the whole sending domain.
    await assertDeliverableEmail(adminEmail);
    created = await createStore({
      storeName,
      adminEmail,
      invitedById: platformUser.id,
    });
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }

  revalidatePath("/platform/stores");

  // The invitations row already exists — created is the record, not a
  // credential that vanishes if this send fails. If Resend won't take it,
  // say so; resendStoreInvitationAction below is exactly that recourse,
  // from the Store's own detail page.
  try {
    await sendInvitationEmail({
      to: created.adminEmail,
      storeName,
      roleLabel: roleLabel("admin"),
      token: created.invitationId,
      hasAccount: created.hasAccount,
    });
  } catch {
    return {
      error:
        "The Store was created and the invitation recorded, but the email failed to send.",
    };
  }

  return {
    storeId: created.storeId,
    slug: created.slug,
    invitedEmail: created.adminEmail,
    hasAccount: created.hasAccount,
  };
}

export async function setStoreStatusAction(
  storeId: string,
  status: "active" | "suspended",
): Promise<PlatformActionResult> {
  await requirePlatformUser();
  try {
    await setStoreStatus({ storeId, status });
    revalidatePath("/platform/stores");
    // A suspended Store must stop resolving to a session for its
    // members — bust the whole tenant layout cache.
    revalidatePath("/", "layout");
    return {};
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
}

/** Re-sends a still-pending invitation issued from `/platform` — the
 *  operator's recourse when the first send bounced or was lost. */
export async function resendStoreInvitationAction(
  storeId: string,
  invitationId: string,
): Promise<PlatformActionResult> {
  const platformUser = await requirePlatformUser();

  let resent: Awaited<ReturnType<typeof resendPlatformInvitation>>;
  try {
    resent = await resendPlatformInvitation(invitationId, platformUser.id);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }

  revalidatePath(`/platform/stores/${storeId}`);

  try {
    await sendInvitationEmail({
      to: resent.email,
      storeName: resent.storeName,
      roleLabel: roleLabel(resent.role),
      token: resent.invitationId,
      hasAccount: resent.hasAccount,
    });
  } catch {
    return { error: "Resent, but the email failed to send." };
  }

  return {};
}

/** Deletes a Store outright — only possible while it's still empty; see
 *  deleteStore's own comment for exactly what that means. Redirects back
 *  to the list since the detail page it was called from no longer
 *  resolves to anything. */
export async function deleteStoreAction(storeId: string): Promise<PlatformActionResult> {
  await requirePlatformUser();
  try {
    await deleteStore(storeId);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/platform/stores");
  redirect("/platform/stores?storeDeleted=1");
}

/** Revokes a still-pending invitation issued from `/platform`. */
export async function cancelStoreInvitationAction(
  storeId: string,
  invitationId: string,
): Promise<PlatformActionResult> {
  await requirePlatformUser();
  try {
    await cancelPlatformInvitation(invitationId);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/platform/stores/${storeId}`);
  return {};
}

/** On success, the address the new Admin's invitation was emailed to. */
export type InviteAdminResult = PlatformActionResult & { invitedEmail?: string };

/** Invites another Admin into an existing Store — the Invite Admin sheet on
 *  the Store's detail page. Same deliverability gate and same
 *  "row first, email second" shape as createStoreAction. */
export async function inviteStoreAdminAction(
  storeId: string,
  _prev: InviteAdminResult | undefined,
  formData: FormData,
): Promise<InviteAdminResult> {
  const platformUser = await requirePlatformUser();
  const email = normalizeEmail(String(formData.get("email") ?? ""));

  let invited: Awaited<ReturnType<typeof inviteStoreAdmin>>;
  try {
    await assertDeliverableEmail(email);
    invited = await inviteStoreAdmin({ storeId, email, invitedById: platformUser.id });
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }

  revalidatePath(`/platform/stores/${storeId}`);

  try {
    await sendInvitationEmail({
      to: invited.email,
      storeName: invited.storeName,
      roleLabel: roleLabel("admin"),
      token: invited.invitationId,
      hasAccount: invited.hasAccount,
    });
  } catch {
    return { error: "The invitation was recorded, but the email failed to send — resend it from Pending." };
  }

  return { invitedEmail: invited.email };
}

/** Promotes an existing member of a Store to Admin. */
export async function makeStoreAdminAction(
  storeId: string,
  userId: string,
): Promise<PlatformActionResult> {
  await requirePlatformUser();
  try {
    await makeStoreAdmin({ storeId, userId });
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/platform/stores/${storeId}`);
  return {};
}

/** Removes one person from one Store; their account stays. */
export async function revokeStoreAccessAction(
  storeId: string,
  userId: string,
): Promise<PlatformActionResult> {
  await requirePlatformUser();
  try {
    await revokeStoreAccess({ storeId, userId });
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/platform/stores/${storeId}`);
  revalidatePath("/platform/stores");
  revalidatePath("/platform/users");
  return {};
}

/** Deletes a person's account outright — every Store they belonged to
 *  loses them. See deletePlatformUser for when that's refused. */
export async function deletePlatformUserAction(
  storeId: string,
  userId: string,
): Promise<PlatformActionResult> {
  await requirePlatformUser();
  try {
    await deletePlatformUser(userId);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath(`/platform/stores/${storeId}`);
  revalidatePath("/platform/stores");
  revalidatePath("/platform/users");
  return {};
}
