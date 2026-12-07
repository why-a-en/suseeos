import { and, desc, eq, gt } from "drizzle-orm";
import type { Db } from "@/db/client";
import { invitations, members, users } from "@/db/schema";
import { isPlatformAdmin } from "@/lib/auth/platform-admins";
import type { AppRole } from "./types";

/** The database or a transaction on it — only reads happen here. */
type Reader = Pick<Db, "select">;

// What an invitation form needs to know about an address *before* it sends
// anything: whether it can be invited at all, and what the person on the
// other end will be asked to do. Shared by a Store Admin's "Add staff" and
// the platform console's "Create Store" / "Invite Admin", so all three say
// the same thing about the same address.
//
// `members`, `users` and `invitations` carry no RLS (see services/staff.ts),
// so every query here filters by `organizationId` by hand. No `next/*` —
// see ./types.ts.

export type InviteeStatus =
  /** No account anywhere: they'll choose a name and password on accept. */
  | { kind: "new" }
  /** Has an account (in another Store, or none any more): they'll sign in
   *  with the password they already use. Deliberately carries no name and
   *  no Store — a Store Admin learns only that the address is registered. */
  | { kind: "existing" }
  /** A still-pending invitation to this Store. Sending again replaces it. */
  | { kind: "invited"; role: AppRole; invitedAt: Date; hasAccount: boolean }
  /** Already a member of this Store — inviting again would do nothing. */
  | { kind: "member"; role: AppRole; memberId: string }
  /** A Platform Admin — operators never join a Store (ADR-0002/0007). */
  | { kind: "operator" };

/**
 * Classifies `email` for an invitation into `organizationId`, or into a
 * Store that doesn't exist yet (`null`, the platform's Create Store form) —
 * in which case it can only be new, existing or an operator.
 *
 * Precedence: operator, then member, then pending invite, then account.
 * `email` must already be normalized (src/lib/email/address.ts).
 */
export async function lookupInvitee(
  tx: Reader,
  input: { organizationId: string | null; email: string },
): Promise<InviteeStatus> {
  const email = input.email.trim().toLowerCase();

  const [account] = await tx
    .select({ id: users.id, role: users.role })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (account && isPlatformAdmin(account.role)) return { kind: "operator" };
  if (!input.organizationId) return account ? { kind: "existing" } : { kind: "new" };

  if (account) {
    const [membership] = await tx
      .select({ id: members.id, role: members.role })
      .from(members)
      .where(and(eq(members.organizationId, input.organizationId), eq(members.userId, account.id)))
      .limit(1);
    if (membership) {
      return { kind: "member", role: membership.role as AppRole, memberId: membership.id };
    }
  }

  const [pending] = await tx
    .select({ role: invitations.role, createdAt: invitations.createdAt })
    .from(invitations)
    .where(
      and(
        eq(invitations.organizationId, input.organizationId),
        eq(invitations.email, email),
        eq(invitations.status, "pending"),
        gt(invitations.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(invitations.createdAt))
    .limit(1);
  if (pending) {
    return {
      kind: "invited",
      role: (pending.role ?? "support_agent") as AppRole,
      invitedAt: pending.createdAt,
      hasAccount: Boolean(account),
    };
  }

  return account ? { kind: "existing" } : { kind: "new" };
}

/** Whether `email` already has an account — picks which invitation email
 *  goes out (sign in with your password vs. choose one). */
export async function emailHasAccount(tx: Reader, email: string): Promise<boolean> {
  const [account] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  return Boolean(account);
}
