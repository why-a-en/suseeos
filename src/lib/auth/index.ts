import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, sql } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import { accounts, invitations, members, organizations, users, verifications } from "@/db/schema";
import { auth } from "./config";
import { hashPassword } from "./hash";
import { isPlatformAdmin } from "./platform-admins";

export { isPlatformAdmin, PLATFORM_ADMIN_ROLE } from "./platform-admins";

// The boundary between better-auth and the rest of the app. Feature code
// imports from here — never from ./config — so swapping the auth library
// stays a change to this file plus tenancy.ts. See ADR-0002 and
// docs/ARCHITECTURE_ROADMAP.md §1.

// The functional role within an Organization. Defined in src/services/types
// so the framework-free side of the codebase owns it, and re-exported here
// because feature code imports everything auth-shaped from this module.
//
// **Two unrelated things are called "admin" in this codebase:**
//
// - AppRole "admin" — a *tenant* role. The reseller's own administrator:
//   manages their staff, sees their reports. Scoped to one Organization
//   like any member, with no power outside it.
// - users.role = PLATFORM_ADMIN_ROLE — *platform* operators. Us. A platform
//   operator has NO tenant footprint (no `members` row, no Organization) and
//   lives only under `/platform`; `resolveSession()` returns a `SessionUser`
//   XOR a `PlatformUser`, never both. They never act inside a client's
//   account — the console manages Stores and users from the outside.
//
// A tenant user can never become a platform operator through anything this
// app exposes: nothing in its own server actions ever writes users.role to
// PLATFORM_ADMIN_ROLE. See docs/adr/0007-platform-admin-role.md.
export type { AppRole } from "@/services/types";
import type { AppRole } from "@/services/types";

/**
 * A signed-in **tenant** user — a member of an Organization, working in the
 * app. The everyday session shape; `requireUser()` returns this.
 */
export type SessionUser = {
  id: string;
  name: string;
  email: string;
  /** The *active* Organization, from the session — not a property of the
   *  user. Also the active Store — ADR-0005 Phase 3 collapsed the two. */
  organizationId: string;
  role: AppRole;
  /** True until they replace a password someone else chose for them. */
  mustChangePassword: boolean;
};

/**
 * A signed-in **platform operator** — us, the people who run SuSeeOS. A
 * platform operator has NO tenant footprint: no `members` row, no
 * Organization, no tenant role. They live only under `/platform` and never
 * act inside a client's account. `users.role = PLATFORM_ADMIN_
 * ROLE` is the single source of truth, so there is no in-app path to
 * becoming one and a database compromise can't grant it on its own — see
 * ./platform-admins.ts.
 *
 * "Platform admin" and the tenant "Admin" role are two deliberately separate
 * axes — see the note at the top of this file.
 */
export type PlatformUser = {
  id: string;
  name: string;
  email: string;
  /** True until they replace a password another operator chose for them —
   *  same meaning as SessionUser's, just read from a lightweight one-off
   *  query rather than the session payload (see resolveSession()). */
  mustChangePassword: boolean;
};

export type ResolvedSession =
  | { kind: "platform"; user: PlatformUser }
  | { kind: "tenant"; user: SessionUser }
  | null;

/**
 * The one place the session cookie is turned into "who is this and what are
 * they". A caller is a platform operator XOR a tenant user, never both.
 *
 * The membership is read on each call rather than baked into the session, so
 * a role change or a suspension takes effect on the next request instead of
 * waiting for the session cookie cache to expire (ADR-0002 decision 3). The
 * cookie cache still spares us the session and user lookups; what remains is
 * one indexed query on `members`.
 *
 * Wrapped in React's `cache()` so a single render resolves it once: a page
 * calls requireUser() and then withCurrentOrganization() calls it again,
 * and without this each navigation paid for the session + membership
 * lookup twice before the first query of its own. Still once per request,
 * never across requests, so the "takes effect on the next request"
 * guarantee above is unchanged. Outside a render (Server Actions) `cache()`
 * is a pass-through, so an action that changes the session and then reads
 * it back still sees the new value.
 */
const resolveSession = cache(async (): Promise<ResolvedSession> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;

  // Impersonation was removed. A session the admin plugin still flags as
  // impersonated (one started before the removal) would otherwise resolve as
  // the *target* tenant user with no banner and no way back — so it resolves
  // to nobody instead, and the operator signs in again as themselves.
  if (session.session.impersonatedBy) return null;

  // A platform operator is a platform session — full stop, no tenant lookup.
  //
  // `session.user.role` rides along with the session lookup at zero extra
  // cost — the admin plugin registers it, so it's in the same cached
  // payload as .id/.name/.email, not a fresh query. mustChangePassword
  // isn't part of that payload (it's ours, not the plugin's), so it costs
  // one lightweight query — but only on this, the rare operator path, never
  // on the tenant path every other request takes.
  if (isPlatformAdmin(session.user.role)) {
    const [row] = await db
      .select({ mustChangePassword: users.mustChangePassword })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    return {
      kind: "platform",
      user: {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
        mustChangePassword: row?.mustChangePassword ?? false,
      },
    };
  }

  const organizationId = session.session.activeOrganizationId;
  // No active Organization means the session predates a membership, or the
  // membership was revoked. Either way there is nothing to scope to.
  if (!organizationId) return null;

  const [row] = await db
    .select({
      role: members.role,
      memberStatus: members.status,
      organizationStatus: organizations.status,
      mustChangePassword: users.mustChangePassword,
    })
    .from(members)
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .innerJoin(users, eq(users.id, members.userId))
    .where(
      and(eq(members.userId, session.user.id), eq(members.organizationId, organizationId)),
    )
    .limit(1);

  if (!row) return null;
  // Two independent suspensions, and either one ends the session:
  //   - the Organization, our lever over a client account (ADR-0002 §8);
  //   - this membership, an Admin's lever over their own staff.
  // Membership status is deliberately not users.banned: that is global, and
  // would lock a shared Supplier out of every reseller they work for.
  if (row.organizationStatus !== "active") return null;
  if (row.memberStatus !== "active") return null;

  return {
    kind: "tenant",
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      organizationId,
      role: row.role as AppRole,
      mustChangePassword: row.mustChangePassword,
    },
  };
});

/**
 * The signed-in tenant user, or null. Null also for a signed-in platform
 * operator — from the tenant app's point of view they are not "a user".
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const resolved = await resolveSession();
  return resolved?.kind === "tenant" ? resolved.user : null;
}

/**
 * Where a signed-in caller belongs — `/platform` for an operator, `/` for a
 * tenant — or null when nobody is signed in. Used by `/login` to bounce an
 * already-authenticated visitor to the right place.
 */
export async function signedInHome(): Promise<string | null> {
  const resolved = await resolveSession();
  if (!resolved) return null;
  return resolved.kind === "platform" ? "/platform" : "/";
}

/**
 * For tenant Server Components / layouts / actions. A platform operator who
 * reaches a tenant route is bounced to `/platform` — the two surfaces don't
 * overlap.
 */
export async function requireUser(): Promise<SessionUser> {
  const resolved = await resolveSession();
  if (!resolved) redirect("/login");
  if (resolved.kind === "platform") redirect("/platform");
  return resolved.user;
}

/**
 * For the platform console (`/platform`) — screens and actions only we, the
 * operator, may reach. A tenant user who reaches one is bounced to `/`.
 * Gated on `users.role = PLATFORM_ADMIN_ROLE` via resolveSession(); there is
 * no in-app path to becoming a platform operator.
 */
export async function requirePlatformUser(): Promise<PlatformUser> {
  const resolved = await resolveSession();
  if (!resolved) redirect("/login");
  if (resolved.kind === "tenant") redirect("/");
  return resolved.user;
}

/**
 * Either kind of signed-in user, undistinguished — for the one screen that
 * deliberately doesn't care which: the password-change page both a tenant
 * user and a platform operator can be forced into. Redirects to `/login`
 * only when there's no session at all; never redirects on kind, since
 * routing *by* kind is exactly what requireUser()/requirePlatformUser()
 * above are for.
 */
export async function requireAnySession(): Promise<Exclude<ResolvedSession, null>> {
  const resolved = await resolveSession();
  if (!resolved) redirect("/login");
  return resolved;
}

/**
 * For screens and actions only an Organization's own Admin may reach.
 *
 * Hiding a shortcut is not access control — every admin Server Action calls
 * this, not just the page that renders the link.
 */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}

/**
 * Replaces the caller's own password — either kind of caller; a platform
 * operator forced into a reset by another operator needs this exactly as
 * much as a tenant user does (see /change-password, the one screen shared
 * across both).
 *
 * `revokeOtherSessions` is deliberately on: someone changing their password
 * because they think another person knows it gains nothing if that person's
 * session stays alive. Clearing `must_change_password` is what releases them
 * from the forced-change redirect.
 */
export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ ok: true; kind: "tenant" | "platform" } | { ok: false; error: string }> {
  const session = await requireAnySession();

  try {
    await auth.api.changePassword({
      body: { currentPassword, newPassword, revokeOtherSessions: true },
      headers: await headers(),
    });
  } catch {
    return { ok: false, error: "Current password is incorrect." };
  }

  await db
    .update(users)
    .set({ mustChangePassword: false, updatedAt: new Date() })
    .where(eq(users.id, session.user.id));

  return { ok: true, kind: session.kind };
}

export type LoginResult = { ok: true } | { ok: false; error: string };

/**
 * Signature unchanged from the self-rolled implementation this replaced, so
 * the login form and its action didn't have to move. Passwords still verify
 * through argon2 (config.ts wires hash.ts into better-auth), which is why
 * migrating users were never asked to reset.
 */
export async function login(email: string, password: string): Promise<LoginResult> {
  try {
    await auth.api.signInEmail({
      body: { email, password },
      headers: await headers(),
    });
    return { ok: true };
  } catch {
    // Same generic error whether the email doesn't exist or the password is
    // wrong — don't leak which one it was.
    return { ok: false, error: "Invalid email or password." };
  }
}

/**
 * The public "forgot password" request (docs/adr/0008-self-service-password-reset.md).
 * Returns nothing on purpose: the caller shows the same "check your email"
 * whether or not the address has an account, so there is nothing here it
 * could branch on. better-auth does the account lookup (with dummy work on
 * a miss, to even out timing); config.ts's sendResetPassword does the
 * cooldown and the after-the-response send.
 *
 * `email` must already be a syntactically valid address — better-auth
 * rejects anything else, and that rejection is swallowed with the rest.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  try {
    await auth.api.requestPasswordReset({ body: { email } });
  } catch (error) {
    console.error("[password-reset] request failed", error);
  }
}

/**
 * The email of the account a still-usable reset link belongs to, or null
 * when the link has expired or was already used.
 *
 * /reset-password checks this before showing the form, so an expired link
 * says so now instead of after they've typed a new password twice. The
 * email matters too: the page names the account it's resetting and hands it
 * to the browser's password manager. Without it the new password is saved
 * under no username, and the next /login gets autofilled with whichever
 * account the browser already knows. On a device that also holds a
 * platform operator's login, that sends a Store Admin into /platform.
 * resetPasswordWithToken re-checks the token regardless.
 */
export async function passwordResetEmail(token: string): Promise<string | null> {
  if (!token) return null;
  const [row] = await db
    .select({ email: users.email })
    .from(verifications)
    .innerJoin(users, sql`${users.id}::text = ${verifications.value}`)
    .where(and(eq(verifications.identifier, `reset-password:${token}`), gt(verifications.expiresAt, new Date())))
    .limit(1);
  return row?.email ?? null;
}

const EXPIRED_RESET_LINK = "This reset link has expired or was already used. Ask for a new one.";

/** `email` is the account that was reset, so /login can be prefilled with
 *  it — see passwordResetEmail for why that matters. */
export type ResetPasswordResult = { ok: true; email: string } | { ok: false; error: string };

/**
 * Sets a new password from a reset link's token. Single-use: better-auth
 * consumes the token as it checks it. On success every session the account
 * has is revoked (config.ts, revokeSessionsOnPasswordReset) and
 * must_change_password is cleared (onPasswordReset).
 *
 * Also signs *this browser* out, whoever it was signed in as: revoking the
 * rows doesn't reach a session cookie whose 5-minute cache (config.ts's
 * cookieCache) still vouches for it, and /login bounces anyone it thinks is
 * signed in — which would strand them away from the screen they're being
 * sent to.
 */
export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
  reqHeaders?: Headers,
): Promise<ResetPasswordResult> {
  // Read before the reset: better-auth deletes the token as it uses it.
  const email = await passwordResetEmail(token);
  if (!email) return { ok: false, error: EXPIRED_RESET_LINK };

  try {
    await auth.api.resetPassword({ body: { token, newPassword } });
  } catch {
    return { ok: false, error: EXPIRED_RESET_LINK };
  }

  try {
    await auth.api.signOut({ headers: await resolveHeaders(reqHeaders) });
  } catch {
    // Nobody was signed in here — the usual case, and nothing to undo.
  }
  return { ok: true, email };
}

export async function logout(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
}

/** Every Organization the signed-in user belongs to — backs the switcher. */
export async function listMemberships(userId: string) {
  return db
    .select({
      organizationId: members.organizationId,
      name: organizations.name,
      role: members.role,
      status: organizations.status,
    })
    .from(members)
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .where(eq(members.userId, userId));
}

/** Re-stamps the session's active Organization. ADR-0002 decision 4. */
export async function setActiveOrganization(organizationId: string): Promise<void> {
  await auth.api.setActiveOrganization({
    body: { organizationId },
    headers: await headers(),
  });
}

// --- Invitations ------------------------------------------------------------
//
// Joining an Organization is by invitation only (ADR-0005 §6). better-auth's
// organization plugin owns the `invitations` row and the send (config.ts's
// `sendInvitationEmail`); everything here is the part the plugin can't do
// for us — inviting from the caller's *active* Organization, and accepting
// before or after the invitee has an account.

/** Resolves the request's headers, or uses the ones a caller already has —
 *  next/headers' own `headers()` throws outside a request scope, which is
 *  exactly where a test calling these functions directly runs, so every
 *  wrapper below takes an optional override instead of calling it blind. */
async function resolveHeaders(override?: Headers): Promise<Headers> {
  return override ?? (await headers());
}

/** Sends (or re-sends) an invitation from the caller's active Organization.
 *  requireAdmin() at the call site is the real gate; the plugin's own
 *  permission check (config.ts's orgAdminRole/orgStaffRole) is defence in
 *  depth, not the primary guard. */
export async function inviteToOrganization(
  input: { email: string; role: AppRole },
  reqHeaders?: Headers,
): Promise<{ invitationId: string }> {
  const result = await auth.api.createInvitation({
    body: { email: input.email, role: input.role, resend: true },
    headers: await resolveHeaders(reqHeaders),
  });
  return { invitationId: result.id };
}

export type InvitationPreview = {
  id: string;
  email: string;
  role: AppRole;
  organizationName: string;
  inviterName: string;
  /** False once accepted/cancelled/rejected, or past expiresAt. accept()
   *  re-checks this itself — this is only for what the accept screen shows. */
  valid: boolean;
  /** Whether `email` already has an account on the platform — decides
   *  whether the accept screen offers "set your password" (signUpEmail
   *  would fail outright on a taken email) or "sign in to accept". */
  hasAccount: boolean;
};

/** The raw signed-in identity, independent of getCurrentUser()'s
 *  Organization-membership resolution — `/invite/accept` needs to know
 *  *who*, if anyone, is asking before any of that applies (a brand-new
 *  invitee mid-signup has zero memberships, which getCurrentUser() would
 *  otherwise read as "not signed in"). */
export async function currentSessionEmail(reqHeaders?: Headers): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await resolveHeaders(reqHeaders) });
  return session?.user.email ?? null;
}

/** Reads an invitation for display on `/invite/accept`, before the invitee
 *  necessarily has a session — `invitations` carries no RLS (it must be
 *  readable pre-auth to get here at all; see its own schema comment), so
 *  this is a plain, unscoped read keyed by the unguessable id in the link. */
export async function getInvitationForAccept(token: string): Promise<InvitationPreview | null> {
  const [row] = await db
    .select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
      organizationName: organizations.name,
      inviterName: users.name,
    })
    .from(invitations)
    .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
    .innerJoin(users, eq(users.id, invitations.inviterId))
    .where(eq(invitations.id, token))
    .limit(1);
  if (!row) return null;

  const [account] = await db.select({ id: users.id }).from(users).where(eq(users.email, row.email)).limit(1);

  return {
    id: row.id,
    email: row.email,
    role: (row.role ?? "support_agent") as AppRole,
    organizationName: row.organizationName,
    inviterName: row.inviterName,
    hasAccount: Boolean(account),
    valid: row.status === "pending" && row.expiresAt > new Date(),
  };
}

/** The membership write shared by both accept paths below. The status flip
 *  is the guard against a double-accept race — an atomic
 *  `UPDATE ... WHERE status = 'pending'`, the same shape better-auth's own
 *  adapter uses, checked by row count rather than a separate lock — and
 *  throwing inside the callback rolls the whole transaction back, so an
 *  expired invitation never ends up marked accepted.
 *
 *  The membership row IS the grant now — ADR-0005 Phase 3 removed the
 *  separate per-Store grant (`member_stores`) this used to also write.
 *
 *  Does NOT touch any session — that used to be a raw `sessions` update
 *  here, and it was wrong: better-auth's session cookie *caches* a signed
 *  snapshot of the session for 5 minutes (config.ts's `cookieCache`), and a
 *  write straight to the table is invisible to a cookie that was cached
 *  before this ran. Both callers below establish or refresh the session
 *  *after* this returns, through a real better-auth call, which is what
 *  actually re-signs the cookie. */
async function finalizeAcceptance(invitationId: string, userId: string): Promise<{ organizationId: string }> {
  // `invitations` carries no RLS (it must be readable before the
  // Organization scope exists at all — see its schema comment), so this
  // plain read is only to learn *which* Organization to scope the rest of
  // the transaction to.
  const [pending] = await db.select().from(invitations).where(eq(invitations.id, invitationId)).limit(1);
  if (!pending || pending.status !== "pending" || pending.expiresAt < new Date()) {
    throw new Error("This invitation is no longer valid.");
  }

  return withOrganizationScope(pending.organizationId, async (tx) => {
    // Re-checked with the same atomic, row-count-guarded update the plain
    // read above can't provide by itself — the guard against a double
    // accept racing this one.
    const [accepted] = await tx
      .update(invitations)
      .set({ status: "accepted" })
      .where(and(eq(invitations.id, invitationId), eq(invitations.status, "pending")))
      .returning();
    if (!accepted || accepted.expiresAt < new Date()) {
      throw new Error("This invitation is no longer valid.");
    }

    await tx
      .insert(members)
      .values({ organizationId: accepted.organizationId, userId, role: accepted.role ?? "support_agent" })
      .onConflictDoNothing();

    return { organizationId: accepted.organizationId };
  });
}

/** Accept path for an email the platform has never seen: creates the
 *  account (their own name + password — nobody else ever sets either,
 *  ADR-0005 §5), grants the membership, *then* signs in.
 *
 *  That order is load-bearing, not incidental. `auth.api.signUpEmail` would
 *  create the account and a session in one call — but the session-create
 *  hook (config.ts) reads `activeOrganizationId` off whatever membership
 *  exists *at that instant*, and finds none yet. The resulting session
 *  cookie caches that null for 5 minutes; finalizeAcceptance granting the
 *  membership a moment later doesn't reach an already-cached cookie.
 *  Creating the account and the membership first, then signing in, means
 *  the hook sees the real membership the only time it looks. Written by
 *  hand (not signUpEmail) for the same reason services/staff.ts's old
 *  addStaff was: signUpEmail issues a session immediately, which here would
 *  mean creating it before the membership exists — the exact problem this
 *  ordering avoids. */
export async function acceptInvitationAsNewUser(
  token: string,
  input: { name: string; password: string },
  reqHeaders?: Headers,
): Promise<{ organizationId: string }> {
  const invitation = await getInvitationForAccept(token);
  if (!invitation || !invitation.valid) throw new Error("This invitation is no longer valid.");

  const [user] = await db
    .insert(users)
    // Verified by construction: only someone who controls this inbox could
    // have reached this form at all.
    .values({ name: input.name, email: invitation.email, emailVerified: true })
    .returning({ id: users.id });
  await db.insert(accounts).values({
    issuer: "local:credential",
    accountId: user.id,
    providerId: "credential",
    userId: user.id,
    password: await hashPassword(input.password),
  });

  const { organizationId } = await finalizeAcceptance(token, user.id);

  await auth.api.signInEmail({
    body: { email: invitation.email, password: input.password },
    headers: await resolveHeaders(reqHeaders),
  });

  return { organizationId };
}

/** Accept path for someone already signed in as the invited address
 *  (typically: they had an account already — ADR-0005 §5's "linking, not
 *  creating"). Guarded at the call site: the caller checks the session's
 *  email matches before offering this. */
export async function acceptInvitationAsCurrentUser(
  token: string,
  reqHeaders?: Headers,
): Promise<{ organizationId: string }> {
  const requestHeaders = await resolveHeaders(reqHeaders);
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) redirect("/login");

  const invitation = await getInvitationForAccept(token);
  if (!invitation || !invitation.valid) throw new Error("This invitation is no longer valid.");
  if (invitation.email.toLowerCase() !== session.user.email.toLowerCase()) {
    throw new Error("You're signed in with a different email than this invitation was sent to.");
  }

  const { organizationId } = await finalizeAcceptance(token, session.user.id);

  // Re-stamps the *live* session's active Organization through the plugin's
  // own endpoint rather than a raw table write — setActiveOrganization
  // re-signs the session cookie (setSessionCookie, inside the plugin),
  // which is what actually makes the change visible; a direct write would
  // hit the same stale-cookie-cache problem finalizeAcceptance's comment
  // describes. It also re-checks membership, which by now exists.
  await auth.api.setActiveOrganization({ body: { organizationId }, headers: requestHeaders });

  return { organizationId };
}

export type PendingInvitation = {
  id: string;
  email: string;
  role: AppRole;
  expiresAt: Date;
};

/** Every still-pending, not-yet-expired invitation for the caller's active
 *  Organization — for the Staff screen's "invited, not yet joined" list.
 *  The plugin's listInvitations returns every status ever reached; accepted
 *  and cancelled ones aren't this screen's concern. */
export async function listPendingInvitations(reqHeaders?: Headers): Promise<PendingInvitation[]> {
  const rows = await auth.api.listInvitations({ headers: await resolveHeaders(reqHeaders) });
  const now = new Date();
  return rows
    .filter((r) => r.status === "pending" && new Date(r.expiresAt) > now)
    .map((r) => ({
      id: r.id,
      email: r.email,
      role: (r.role ?? "support_agent") as AppRole,
      expiresAt: new Date(r.expiresAt),
    }));
}

/** Revokes a pending invitation — requireAdmin() at the call site is the
 *  real gate; the plugin's own invitation:cancel permission (orgAdminRole
 *  only) is defence in depth. */
export async function cancelOrganizationInvitation(invitationId: string, reqHeaders?: Headers): Promise<void> {
  await auth.api.cancelInvitation({ body: { invitationId }, headers: await resolveHeaders(reqHeaders) });
}

// Display labels. A Record keyed on AppRole, not a ternary: adding a role
// makes this a compile error until the map is extended, rather than silently
// falling through to the wrong label.
const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  support_agent: "Support Agent",
  supplier: "Supplier",
};

export function roleLabel(role: AppRole): string {
  return ROLE_LABELS[role];
}
