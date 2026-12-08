"use server";

import { revalidatePath } from "next/cache";
import { cancelOrganizationInvitation, inviteToOrganization, requireAdmin } from "@/lib/auth";
import { assertDeliverableEmail, normalizeEmail } from "@/lib/email/address";
import { sendCredentialsEmail } from "@/lib/email/send";
import { withCurrentOrganization } from "@/lib/tenancy";
import { lookupInvitee, type InviteeStatus } from "@/services/invitee";
import { changeStaffRole, removeStaff, resetStaffPassword, setStaffStatus } from "@/services/staff";
import { ServiceError, type AppRole } from "@/services/types";

// Thin wrappers. Every rule lives in src/services/staff.ts; what belongs
// here is exactly what a service cannot do — check the session, tell Next.js
// to re-render, and send the credential email (I/O we keep out of the
// service's transaction). See docs/ARCHITECTURE_ROADMAP.md §4.

export type StaffActionResult = { error?: string };

/** On success, the address the credential was emailed to. */
export type IssuedPasswordResult = StaffActionResult & { emailedTo?: string };

/** The live check's answer: deliverable or not, and if so, what inviting
 *  this address would mean (services/invitee.ts). */
export type StaffEmailCheck = StaffActionResult & { invitee?: InviteeStatus };

/**
 * Live, as-you-type check behind Add staff's email field (useEmailCheck) —
 * the same checks sendInvite() below runs at submit, run early so a typo, a
 * known-bouncing address, or someone already on the staff is caught before
 * "Send invitation" is even tappable, and so the Admin knows whether the
 * invitee will set a password or sign in with the one they have.
 */
export async function checkStaffEmailAction(email: string): Promise<StaffEmailCheck> {
  await requireAdmin();
  const normalized = normalizeEmail(email);
  // Who they are first: "already on your staff" is the more useful thing to
  // hear about a member's address, and it can't be invited either way.
  const invitee = await withCurrentOrganization((ctx) =>
    lookupInvitee(ctx.tx, { organizationId: ctx.organizationId, email: normalized }),
  );
  if (refusal(invitee)) return { invitee };
  try {
    await assertDeliverableEmail(normalized);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  return { invitee };
}

/** Why an address can't be invited, as the Admin should read it — the
 *  submit-time twin of the status line's blocking states. */
function refusal(invitee: InviteeStatus): string | null {
  if (invitee.kind === "operator") return "That address belongs to a Platform Admin. Operators can't join a store.";
  if (invitee.kind === "member") {
    return invitee.role === "admin"
      ? "They're already an Admin of this store."
      : "They're already a member of this store. Change their role from their profile.";
  }
  return null;
}

type Ctx = Parameters<Parameters<typeof withCurrentOrganization>[0]>[0];

/**
 * requireAdmin() on every action, not just on the page that renders the
 * link. Hiding a shortcut is not access control.
 */
async function asAdmin<T>(
  fn: (ctx: Ctx) => Promise<T>,
): Promise<{ value: T; error?: undefined } | { value?: undefined; error: string }> {
  await requireAdmin();
  try {
    const value = await withCurrentOrganization(fn);
    revalidatePath("/admin/staff");
    return { value };
  } catch (error) {
    // A rule the Admin broke, shown to them verbatim. Anything else is a
    // bug and should keep its stack rather than be flattened into a string.
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
}

/** On success, the address an invitation was sent to. No name to collect —
 *  the invitee sets their own on accept (docs/adr/0005-store-as-sole-tenant.md
 *  §5); nothing here creates an account. */
export type InvitationSentResult = StaffActionResult & { invitedEmail?: string };

/** Shared by a fresh "Add staff" submit and "Resend" on an existing pending
 *  row — both are exactly "invite this email to this role", the plugin's
 *  own resend:true (config.ts) is what makes the second one supersede the
 *  first rather than double up. */
async function sendInvite(email: string, role: AppRole): Promise<InvitationSentResult> {
  // Deliverability first — the plugin would otherwise write an invitations
  // row for an address that can only bounce. ServiceError here is a message
  // for the Admin.
  try {
    await assertDeliverableEmail(email);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }

  // Re-checked here, not trusted from the form: the live check can be
  // stale, and the plugin's own "already a member" error reads like a bug.
  const invitee = await withCurrentOrganization((ctx) =>
    lookupInvitee(ctx.tx, { organizationId: ctx.organizationId, email }),
  );
  const refused = refusal(invitee);
  if (refused) return { error: refused };

  try {
    await inviteToOrganization({ email, role });
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Couldn't send the invitation. Try again from Staff.",
    };
  }

  revalidatePath("/admin/staff");
  return { invitedEmail: email };
}

export async function addStaffAction(
  _prev: InvitationSentResult | undefined,
  formData: FormData,
): Promise<InvitationSentResult> {
  await requireAdmin();
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const role = String(formData.get("role") ?? "support_agent") as AppRole;
  return sendInvite(email, role);
}

export async function resendInviteAction(email: string, role: AppRole): Promise<InvitationSentResult> {
  await requireAdmin();
  return sendInvite(normalizeEmail(email), role);
}

export async function cancelInviteAction(invitationId: string): Promise<StaffActionResult> {
  await requireAdmin();
  try {
    await cancelOrganizationInvitation(invitationId);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Couldn't cancel the invitation." };
  }
  revalidatePath("/admin/staff");
  return {};
}

export async function resetStaffPasswordAction(
  memberId: string,
): Promise<IssuedPasswordResult> {
  const result = await asAdmin((ctx) => resetStaffPassword(ctx, memberId));
  if (result.error !== undefined) return { error: result.error };
  const { value } = result;

  try {
    await sendCredentialsEmail({
      to: value.email,
      name: value.name,
      temporaryPassword: value.temporaryPassword,
      organizationName: value.organizationName,
    });
  } catch {
    return {
      error:
        "The password was reset, but the email failed to send. Try Reset password again.",
    };
  }

  return { emailedTo: value.email };
}

export async function changeStaffRoleAction(
  memberId: string,
  role: AppRole,
): Promise<StaffActionResult> {
  const { error } = await asAdmin((ctx) => changeStaffRole(ctx, { memberId, role }));
  return error ? { error } : {};
}

export async function setStaffStatusAction(
  memberId: string,
  status: "active" | "suspended",
): Promise<StaffActionResult> {
  const { error } = await asAdmin((ctx) => setStaffStatus(ctx, { memberId, status }));
  return error ? { error } : {};
}

export async function removeStaffAction(memberId: string): Promise<StaffActionResult> {
  const { error } = await asAdmin((ctx) => removeStaff(ctx, memberId));
  return error ? { error } : {};
}
