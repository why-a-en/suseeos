import { cache } from "react";
import { and, count, desc, eq, gte, ne } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import {
  accounts,
  customers,
  impersonationEvents,
  invitations,
  members,
  orders,
  organizations,
  products,
  sessions,
  users,
} from "@/db/schema";
import { isPlatformAdmin } from "@/lib/auth/platform-admins";
import { hashPassword } from "@/lib/auth/hash";
import { isValidEmailSyntax } from "@/lib/email/address";
import { emailHasAccount, lookupInvitee } from "./invitee";
import { generateTemporaryPassword } from "./password";
import { ServiceError, type AppRole } from "./types";

// Invitations expire in 7 days everywhere they're issued — kept in sync by
// hand with the org plugin's own `invitationExpiresIn` (config.ts) since
// this file writes the row directly rather than through the plugin (see
// createStore's own comment for why).
const INVITATION_EXPIRES_IN_MS = 60 * 60 * 24 * 7 * 1000;

// The platform console — provisioning and suspending client Stores. This is
// *us*, the operator, not a tenant Admin, so unlike every other service here
// it doesn't take a `ServiceContext`: there is no Organization to scope to
// (it creates one), and every table it touches — organizations, users,
// accounts, members — is RLS-exempt (see DATA_MODEL §5). It imports `db`
// directly for the same reason `withOrganizationScope` lives in db/client
// rather than in a service.
//
// One `organizations` row IS the Store (ADR-0005 Phase 3 collapsed the
// sub-Store layer this used to also provision) — nothing left for its Admin
// to set up beyond accepting the invite below.

export type StoreSummary = {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
  memberCount: number;
  createdAt: Date;
  /** Still-pending, not-yet-expired invitations — nearly always the first
   *  Admin's. A Store with members 0 and one of these is one whose Admin
   *  never accepted, which is what the operator Home's "Needs attention"
   *  panel surfaces. */
  pendingInvitations: number;
  /** When the soonest of those lapses; null with none pending. */
  nextInviteExpiresAt: Date | null;
  /** The Store's longest-standing active Admin — who to contact about it.
   *  Null until someone has accepted. */
  admin: { name: string; email: string } | null;
  /** The newest pending Admin invitation, expired ones included (they can
   *  be resent). Null when none was sent or it was cancelled. */
  adminInvite: { id: string; email: string; expiresAt: Date } | null;
};

/** Cached per request: the platform layout (the sidebar's attention count)
 *  and the page inside it both need it. */
export const listStores = cache(async (): Promise<StoreSummary[]> => {
  const rows = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      status: organizations.status,
      createdAt: organizations.createdAt,
      memberCount: count(members.id),
    })
    .from(organizations)
    .leftJoin(members, eq(members.organizationId, organizations.id))
    .groupBy(organizations.id)
    .orderBy(desc(organizations.createdAt));

  // Separate queries rather than more joins: joining either onto the members
  // join above would multiply the member count.
  const [inviteRows, adminRows] = await Promise.all([
    db
      .select({
        id: invitations.id,
        organizationId: invitations.organizationId,
        email: invitations.email,
        role: invitations.role,
        expiresAt: invitations.expiresAt,
      })
      .from(invitations)
      .where(eq(invitations.status, "pending"))
      .orderBy(desc(invitations.createdAt)),
    db
      .select({ organizationId: members.organizationId, name: users.name, email: users.email })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(and(eq(members.role, "admin"), eq(members.status, "active")))
      .orderBy(members.createdAt),
  ]);

  const now = new Date();
  return rows.map((r) => {
    const invites = inviteRows.filter((i) => i.organizationId === r.id);
    const live = invites.map((i) => i.expiresAt).filter((expiresAt) => expiresAt > now);
    const admin = adminRows.find((a) => a.organizationId === r.id);
    const adminInvite = invites.find((i) => (i.role ?? "admin") === "admin");
    return {
      ...r,
      pendingInvitations: live.length,
      nextInviteExpiresAt: live.length ? new Date(Math.min(...live.map((d) => d.getTime()))) : null,
      admin: admin ? { name: admin.name, email: admin.email } : null,
      adminInvite: adminInvite
        ? { id: adminInvite.id, email: adminInvite.email, expiresAt: adminInvite.expiresAt }
        : null,
    };
  });
});

export type StoreDetail = {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended";
  createdAt: Date;
  members: {
    userId: string;
    name: string;
    email: string;
    role: AppRole;
    status: "active" | "suspended";
    joinedAt: Date;
  }[];
  /** Still-pending invitations, expired ones included (flagged, so they
   *  can be resent) — almost always just the first Admin's, until it's
   *  accepted. See resendPlatformInvitation /
   *  cancelPlatformInvitation below for why this isn't the same
   *  listPendingInvitations() the tenant Staff screen uses. */
  pendingInvitations: {
    id: string;
    email: string;
    role: AppRole;
    expiresAt: Date;
    expired: boolean;
  }[];
  /** Whether deleteStore would accept this Store right now — no Customers,
   *  Products, Orders, or impersonation history. Gates the delete button;
   *  deleteStore re-checks server-side rather than trusting this. */
  canDelete: boolean;
  /** Why not, in a sentence, when canDelete is false — shown in place of a
   *  bare disabled button. */
  deleteBlockedReason: string | null;
};

/** One Store, everyone in it, and anyone still waiting to accept.
 *  Null for an unknown id. */
export async function getStoreDetail(
  storeId: string,
): Promise<StoreDetail | null> {
  const [org] = await db
    .select({
      id: organizations.id,
      name: organizations.name,
      slug: organizations.slug,
      status: organizations.status,
      createdAt: organizations.createdAt,
    })
    .from(organizations)
    .where(eq(organizations.id, storeId))
    .limit(1);
  if (!org) return null;

  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      role: members.role,
      status: members.status,
      joinedAt: members.createdAt,
    })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(eq(members.organizationId, storeId))
    .orderBy(members.createdAt);

  // Expired ones too — still `pending`, just past expiresAt — so the
  // operator can see who never accepted and resend (resendPlatformInvitation
  // issues a fresh 7-day row either way).
  const now = new Date();
  const inviteRows = await db
    .select({ id: invitations.id, email: invitations.email, role: invitations.role, expiresAt: invitations.expiresAt })
    .from(invitations)
    .where(and(eq(invitations.organizationId, storeId), eq(invitations.status, "pending")))
    .orderBy(desc(invitations.createdAt));

  const { canDelete, reason } = await checkStoreDeletable(storeId, org.name);

  return {
    ...org,
    members: rows.map((r) => ({ ...r, role: r.role as AppRole })),
    pendingInvitations: inviteRows.map((r) => ({
      ...r,
      role: (r.role ?? "admin") as AppRole,
      expired: r.expiresAt <= now,
    })),
    canDelete,
    deleteBlockedReason: canDelete ? null : (reason ?? null),
  };
}

export type PlatformMetrics = {
  stores: { total: number; suspended: number };
  users: number;
  members: { active: number; byRole: Record<AppRole, number> };
  newLast7Days: { stores: number; users: number };
};

/**
 * A glance at the whole platform. Every count is on an RLS-exempt table
 * (organizations / users / members) — no per-tenant fan-out, no owner
 * connection. Cross-tenant order/store volume is deliberately not here: it
 * would need one or the other, and neither is worth it for a headline
 * number yet.
 */
export async function platformMetrics(): Promise<PlatformMetrics> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [orgTotal] = await db.select({ n: count() }).from(organizations);
  const [orgSuspended] = await db
    .select({ n: count() })
    .from(organizations)
    .where(eq(organizations.status, "suspended"));
  const [orgNew] = await db
    .select({ n: count() })
    .from(organizations)
    .where(gte(organizations.createdAt, since));

  const [userTotal] = await db.select({ n: count() }).from(users);
  const [userNew] = await db.select({ n: count() }).from(users).where(gte(users.createdAt, since));

  const [memberTotal] = await db
    .select({ n: count() })
    .from(members)
    .where(eq(members.status, "active"));
  const roleRows = await db
    .select({ role: members.role, n: count() })
    .from(members)
    .where(eq(members.status, "active"))
    .groupBy(members.role);

  const byRole: Record<AppRole, number> = { admin: 0, support_agent: 0, supplier: 0 };
  for (const r of roleRows) {
    if (r.role === "admin" || r.role === "support_agent" || r.role === "supplier") {
      byRole[r.role] = r.n;
    }
  }

  return {
    stores: { total: orgTotal.n, suspended: orgSuspended.n },
    users: userTotal.n,
    members: { active: memberTotal.n, byRole },
    newLast7Days: { stores: orgNew.n, users: userNew.n },
  };
}

export type PlatformUserRow = {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  /** True for a platform operator — they have no memberships and never touch the tenant app. */
  isOperator: boolean;
  memberships: {
    storeId: string;
    storeName: string;
    storeSlug: string;
    storeStatus: "active" | "suspended";
    role: AppRole;
    memberStatus: "active" | "suspended";
  }[];
};

/**
 * Every person on the platform, with the Stores they belong to.
 * No pagination yet — an operator tool at this volume. All from RLS-exempt
 * tables.
 */
export async function listUsers(): Promise<PlatformUserRow[]> {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      createdAt: users.createdAt,
      // Aliased — members.role below is the tenant AppRole, a completely
      // different axis from this one (docs/adr/0007-platform-admin-role.md).
      platformRole: users.role,
      storeId: organizations.id,
      storeName: organizations.name,
      storeSlug: organizations.slug,
      storeStatus: organizations.status,
      role: members.role,
      memberStatus: members.status,
    })
    .from(users)
    .leftJoin(members, eq(members.userId, users.id))
    .leftJoin(organizations, eq(organizations.id, members.organizationId))
    .orderBy(desc(users.createdAt));

  const byUser = new Map<string, PlatformUserRow>();
  for (const r of rows) {
    let u = byUser.get(r.id);
    if (!u) {
      u = {
        id: r.id,
        name: r.name,
        email: r.email,
        createdAt: r.createdAt,
        isOperator: isPlatformAdmin(r.platformRole),
        memberships: [],
      };
      byUser.set(r.id, u);
    }
    if (r.storeId && r.storeName && r.storeSlug && r.storeStatus && r.role && r.memberStatus) {
      u.memberships.push({
        storeId: r.storeId,
        storeName: r.storeName,
        storeSlug: r.storeSlug,
        storeStatus: r.storeStatus,
        role: r.role as AppRole,
        memberStatus: r.memberStatus,
      });
    }
  }
  return [...byUser.values()];
}

/**
 * Resets a fellow operator's password from the platform console — the
 * piece PLATFORM_ADMIN_USER_IDS never had (ADR-0007): a Platform Admin has
 * no `members` row, so the tenant staff-reset flow (services/staff.ts)
 * can't reach them, and until now nothing else could either. Same shape as
 * that flow deliberately: generated, never chosen by the resetter, one-time,
 * forces replacement on next sign-in — the resetter must not retain
 * standing access via a password only they know (ADR-0003).
 */
export async function resetOperatorPassword(
  targetUserId: string,
): Promise<{ email: string; name: string; temporaryPassword: string }> {
  const [target] = await db
    .select({ id: users.id, email: users.email, name: users.name, role: users.role })
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);
  if (!target) throw new ServiceError("That operator no longer exists.");
  if (!isPlatformAdmin(target.role)) {
    throw new ServiceError("That account isn't a Platform Admin.");
  }

  const [account] = await db
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.userId, target.id), eq(accounts.providerId, "credential")))
    .limit(1);
  if (!account) throw new ServiceError("That account has no password to reset.");

  const temporaryPassword = generateTemporaryPassword();
  await db
    .update(accounts)
    .set({ password: await hashPassword(temporaryPassword), updatedAt: new Date() })
    .where(eq(accounts.id, account.id));
  await db
    .update(users)
    .set({ mustChangePassword: true, updatedAt: new Date() })
    .where(eq(users.id, target.id));

  return { email: target.email, name: target.name, temporaryPassword };
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type NewStore = {
  storeId: string;
  slug: string;
  adminEmail: string;
  invitationId: string;
  /** The Admin already has an account (another Store) — picks the email. */
  hasAccount: boolean;
};

/**
 * Creates a client Store and invites its first Admin, in one
 * transaction — the in-app equivalent of `pnpm store:create`.
 *
 * The invitation is written directly rather than through the org plugin's
 * `createInvitation` endpoint: that endpoint requires a session with an
 * *active membership* in the target Organization (`orgSessionMiddleware`),
 * and a Platform Admin has no membership anywhere — they aren't a tenant
 * user at all (ADR-0002). Same shape either way: a `pending` row, the
 * invitee sets their own name and password on accept
 * (docs/adr/0005-store-as-sole-tenant.md §5/§6).
 */
export async function createStore(input: {
  storeName: string;
  adminEmail: string;
  invitedById: string;
}): Promise<NewStore> {
  const name = input.storeName.trim();
  const adminEmail = input.adminEmail.trim().toLowerCase();

  if (!name) throw new ServiceError("Store name is required.");
  if (!isValidEmailSyntax(adminEmail)) throw new ServiceError("Enter a valid Admin email.");

  const slug = slugify(name);
  if (!slug) throw new ServiceError("That name has no letters or digits to slugify.");

  return db.transaction(async (tx) => {
    // Before anything is written: an operator's address can't be a Store's
    // Admin (ADR-0002/0007) — inviteStoreAdmin already refused this; this
    // path didn't.
    const invitee = await lookupInvitee(tx, { organizationId: null, email: adminEmail });
    if (invitee.kind === "operator") {
      throw new ServiceError("That address belongs to a Platform Admin. Operators can't join a store.");
    }

    const [slugTaken] = await tx
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.slug, slug))
      .limit(1);
    if (slugTaken) {
      throw new ServiceError(`A Store named something like "${name}" already exists.`);
    }

    const [org] = await tx
      .insert(organizations)
      .values({ name, slug })
      .returning({ id: organizations.id, slug: organizations.slug });

    const [invitation] = await tx
      .insert(invitations)
      .values({
        organizationId: org.id,
        email: adminEmail,
        role: "admin",
        inviterId: input.invitedById,
        expiresAt: new Date(Date.now() + INVITATION_EXPIRES_IN_MS),
      })
      .returning({ id: invitations.id });

    return {
      storeId: org.id,
      slug: org.slug,
      adminEmail,
      invitationId: invitation.id,
      hasAccount: invitee.kind === "existing",
    };
  });
}

export async function setStoreStatus(input: {
  storeId: string;
  status: "active" | "suspended";
}): Promise<void> {
  await db
    .update(organizations)
    .set({ status: input.status })
    .where(eq(organizations.id, input.storeId));
}

/**
 * Whether `deleteStore` would accept this Store right now, and why not if
 * it wouldn't. Shared by `getStoreDetail` (to gate the button) and
 * `deleteStore` itself (to re-check server-side rather than trust the
 * caller).
 *
 * `customers`/`products`/`orders` are RLS-scoped (docs/DATA_MODEL.md §5),
 * so counting them needs `withOrganizationScope` — a Platform Admin has no
 * membership to derive that scope from the session the way tenant code
 * does, so it's supplied directly, the same reason platformMetrics above
 * stays off these tables for its own cross-tenant counts.
 */
async function checkStoreDeletable(
  storeId: string,
  storeName: string,
): Promise<{ canDelete: boolean; reason?: string }> {
  const { customerCount, productCount, orderCount } = await withOrganizationScope(storeId, async (tx) => {
    const [{ n: customerCount }] = await tx
      .select({ n: count() })
      .from(customers)
      .where(eq(customers.organizationId, storeId));
    const [{ n: productCount }] = await tx
      .select({ n: count() })
      .from(products)
      .where(eq(products.organizationId, storeId));
    const [{ n: orderCount }] = await tx
      .select({ n: count() })
      .from(orders)
      .where(eq(orders.organizationId, storeId));
    return { customerCount, productCount, orderCount };
  });
  if (customerCount > 0 || productCount > 0 || orderCount > 0) {
    return {
      canDelete: false,
      reason: `${storeName} has Customers, Products, or Orders on record — suspend it instead of deleting.`,
    };
  }

  // Not RLS-scoped — an audit trail, not tenant data (see its own comment
  // in db/schema.ts) — so a plain read is correct here, not an oversight.
  // Impersonation itself is gone (ADR-0002 update, 2026-12-06), but its
  // history isn't — and the FK from impersonation_events would block the
  // delete regardless.
  const [{ n: impersonationCount }] = await db
    .select({ n: count() })
    .from(impersonationEvents)
    .where(eq(impersonationEvents.organizationId, storeId));
  if (impersonationCount > 0) {
    return {
      canDelete: false,
      reason: `${storeName} has impersonation history on record — suspend it instead of deleting.`,
    };
  }

  return { canDelete: true };
}

/**
 * Deletes a Store outright — the narrow exception to "suspension is the
 * only lever" (ADR-0002 §8). Only safe while the Store is still empty
 * (`checkStoreDeletable` above): `customers`/`products`/`orders` FK to
 * `organizations` with no `onDelete` (ADR-0002's recorded gap —
 * off-boarding a tenant WITH data still needs hand-written SQL,
 * deliberately, since cascading through those would take order history
 * with it). This covers the other case — a Store created by mistake, or
 * still on its unaccepted first invite — where nothing of record would be
 * lost.
 *
 * The check and the delete aren't one transaction — `checkStoreDeletable`
 * needs its own (`withOrganizationScope` opens one to set the RLS session
 * variable). A write landing in between is still caught: those same FKs
 * make Postgres itself refuse the delete, just as a raw error instead of
 * this function's friendlier one.
 *
 * `members`/`invitations` cascade automatically. `sessions` is cleared by
 * hand: ephemeral auth state, not data of record, but its FK isn't
 * cascading either. `impersonationEvents` is the one thing this
 * deliberately never touches — append-only audit, so a Store any operator
 * has ever impersonated into is no longer eligible.
 */
export async function deleteStore(storeId: string): Promise<void> {
  const [org] = await db
    .select({ id: organizations.id, name: organizations.name })
    .from(organizations)
    .where(eq(organizations.id, storeId))
    .limit(1);
  if (!org) throw new ServiceError("That Store no longer exists.");

  const { canDelete, reason } = await checkStoreDeletable(storeId, org.name);
  if (!canDelete) throw new ServiceError(reason!);

  await db.transaction(async (tx) => {
    await tx
      .update(sessions)
      .set({ activeOrganizationId: null })
      .where(eq(sessions.activeOrganizationId, storeId));
    await tx.delete(organizations).where(eq(organizations.id, storeId));
  });
}

export type ResentInvitation = {
  invitationId: string;
  email: string;
  role: AppRole;
  storeName: string;
  hasAccount: boolean;
};

/**
 * Resends a still-pending invitation from the operator console — cancels
 * the old row and writes a fresh one (new id/token, new 7-day window), the
 * same shape config.ts's `cancelPendingInvitationsOnReInvite` gives a
 * tenant Admin's resend. Can't reuse auth/index.ts's `inviteToOrganization`
 * for this: it infers *which* Organization from the caller's own active
 * membership (`auth.api.createInvitation`), and a Platform Admin has none —
 * the same reason `createStore` above writes its row directly.
 */
export async function resendPlatformInvitation(
  invitationId: string,
  invitedById: string,
): Promise<ResentInvitation> {
  return db.transaction(async (tx) => {
    const [pending] = await tx
      .select()
      .from(invitations)
      .where(and(eq(invitations.id, invitationId), eq(invitations.status, "pending")))
      .limit(1);
    if (!pending) throw new ServiceError("That invitation is no longer pending.");

    await tx.update(invitations).set({ status: "cancelled" }).where(eq(invitations.id, invitationId));

    const [fresh] = await tx
      .insert(invitations)
      .values({
        organizationId: pending.organizationId,
        email: pending.email,
        role: pending.role,
        inviterId: invitedById,
        expiresAt: new Date(Date.now() + INVITATION_EXPIRES_IN_MS),
      })
      .returning({ id: invitations.id });

    const [org] = await tx
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, pending.organizationId))
      .limit(1);

    return {
      invitationId: fresh.id,
      email: pending.email,
      role: (pending.role ?? "admin") as AppRole,
      storeName: org?.name ?? "",
      hasAccount: await emailHasAccount(tx, pending.email),
    };
  });
}

/** Revokes a still-pending invitation from the operator console. Same
 *  reasoning as resendPlatformInvitation above for why this is a direct
 *  write rather than `auth.api.cancelInvitation`. */
export async function cancelPlatformInvitation(invitationId: string): Promise<void> {
  await db
    .update(invitations)
    .set({ status: "cancelled" })
    .where(and(eq(invitations.id, invitationId), eq(invitations.status, "pending")));
}

export type StoreAdminInvitation = {
  invitationId: string;
  email: string;
  storeName: string;
  hasAccount: boolean;
};

/**
 * Invites another Admin into an existing Store from the operator console —
 * the same direct `invitations` write `createStore` makes for the first one,
 * for the same reason (a Platform Admin has no membership to run
 * `auth.api.createInvitation` from).
 *
 * Refuses an address that's already a member of this Store: accepting would
 * hit `finalizeAcceptance`'s `onConflictDoNothing` and quietly leave their
 * existing role in place — `makeStoreAdmin` below is the path for them.
 * Refuses a Platform Admin's address too: operators are never tenant users
 * (ADR-0002/0007). Any still-pending invitation to the same address in this
 * Store is cancelled and replaced, matching config.ts's
 * `cancelPendingInvitationsOnReInvite` for tenant-issued invites.
 */
export async function inviteStoreAdmin(input: {
  storeId: string;
  email: string;
  invitedById: string;
}): Promise<StoreAdminInvitation> {
  const email = input.email.trim().toLowerCase();
  if (!isValidEmailSyntax(email)) throw new ServiceError("Enter a valid email.");

  return db.transaction(async (tx) => {
    const [org] = await tx
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, input.storeId))
      .limit(1);
    if (!org) throw new ServiceError("That Store no longer exists.");

    const [existing] = await tx
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing) {
      if (isPlatformAdmin(existing.role)) {
        throw new ServiceError("That address belongs to a Platform Admin — operators can't join a Store.");
      }
      const [membership] = await tx
        .select({ role: members.role })
        .from(members)
        .where(and(eq(members.organizationId, org.id), eq(members.userId, existing.id)))
        .limit(1);
      if (membership) {
        throw new ServiceError(
          membership.role === "admin"
            ? `${email} is already an Admin of ${org.name}.`
            : `${email} is already a member of ${org.name} — open them under Members and make them Admin instead.`,
        );
      }
    }

    await tx
      .update(invitations)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(invitations.organizationId, org.id),
          eq(invitations.email, email),
          eq(invitations.status, "pending"),
        ),
      );

    const [invitation] = await tx
      .insert(invitations)
      .values({
        organizationId: org.id,
        email,
        role: "admin",
        inviterId: input.invitedById,
        expiresAt: new Date(Date.now() + INVITATION_EXPIRES_IN_MS),
      })
      .returning({ id: invitations.id });

    return { invitationId: invitation.id, email, storeName: org.name, hasAccount: Boolean(existing) };
  });
}

/**
 * Promotes an existing member of a Store to Admin from the operator console
 * — the counterpart to `inviteStoreAdmin` for someone already inside. Only
 * ever raises a role: demoting stays with the Store's own Admins
 * (services/staff.ts's `changeStaffRole`, which guards the last Admin).
 */
export async function makeStoreAdmin(input: { storeId: string; userId: string }): Promise<void> {
  const [membership] = await db
    .select({ id: members.id, role: members.role })
    .from(members)
    .where(and(eq(members.organizationId, input.storeId), eq(members.userId, input.userId)))
    .limit(1);
  if (!membership) throw new ServiceError("That person is no longer a member of this Store.");
  if (membership.role === "admin") throw new ServiceError("They're already an Admin.");

  await db.update(members).set({ role: "admin" }).where(eq(members.id, membership.id));
}

/** Throws if removing `userId` would leave `storeId` with no active Admin —
 *  a Store nobody can run from the inside. Pending Admin invitations don't
 *  count: they may never be accepted. */
async function assertNotLastStoreAdmin(
  tx: Pick<typeof db, "select">,
  storeId: string,
  userId: string,
  storeName: string,
): Promise<void> {
  const [{ n }] = await tx
    .select({ n: count() })
    .from(members)
    .where(
      and(
        eq(members.organizationId, storeId),
        eq(members.role, "admin"),
        eq(members.status, "active"),
        ne(members.userId, userId),
      ),
    );
  if (n === 0) {
    throw new ServiceError(
      `They're the only active Admin of ${storeName}. Invite or promote another Admin first.`,
    );
  }
}

/**
 * Revokes one person's access to one Store from the operator console —
 * deletes their `members` row, which IS the grant (ADR-0005 Phase 3), so
 * their next request there resolves to no session. Their account and any
 * other Store memberships are untouched, and so is everything they created
 * here (orders/products keep `created_by`).
 */
export async function revokeStoreAccess(input: { storeId: string; userId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: members.id, role: members.role, storeName: organizations.name })
      .from(members)
      .innerJoin(organizations, eq(organizations.id, members.organizationId))
      .where(and(eq(members.organizationId, input.storeId), eq(members.userId, input.userId)))
      .limit(1);
    if (!row) throw new ServiceError("That person is no longer a member of this Store.");
    if (row.role === "admin") {
      await assertNotLastStoreAdmin(tx, input.storeId, input.userId, row.storeName);
    }

    await tx.delete(members).where(eq(members.id, row.id));
    await tx
      .update(sessions)
      .set({ activeOrganizationId: null })
      .where(and(eq(sessions.userId, input.userId), eq(sessions.activeOrganizationId, input.storeId)));
  });
}

/**
 * Deletes a person's account outright — every membership, session and
 * login goes with it (those FKs cascade). Like `deleteStore`, only while
 * nothing of record points at them: `orders`/`products.created_by` and
 * `impersonation_events` reference `users` with no `onDelete`, deliberately
 * — history isn't rewritten to forget who did it. Anyone with that on
 * record gets `revokeStoreAccess` instead.
 *
 * Refuses a Platform Admin (operators are managed by
 * scripts/grant-platform-admin.mts, never in-app — ADR-0007) and anyone
 * who's the last active Admin of any Store they belong to.
 */
export async function deletePlatformUser(userId: string): Promise<{ email: string }> {
  const [target] = await db
    .select({ id: users.id, email: users.email, role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!target) throw new ServiceError("That person no longer exists.");
  if (isPlatformAdmin(target.role)) throw new ServiceError("Platform Admins can't be deleted here.");

  const memberships = await db
    .select({ storeId: members.organizationId, role: members.role, storeName: organizations.name })
    .from(members)
    .innerJoin(organizations, eq(organizations.id, members.organizationId))
    .where(eq(members.userId, userId));

  for (const m of memberships) {
    if (m.role === "admin") await assertNotLastStoreAdmin(db, m.storeId, userId, m.storeName);

    // RLS-scoped tables — counted inside each Store's own scope, the same
    // way checkStoreDeletable does.
    const created = await withOrganizationScope(m.storeId, async (tx) => {
      const [{ n: orderCount }] = await tx
        .select({ n: count() })
        .from(orders)
        .where(and(eq(orders.organizationId, m.storeId), eq(orders.createdBy, userId)));
      const [{ n: productCount }] = await tx
        .select({ n: count() })
        .from(products)
        .where(and(eq(products.organizationId, m.storeId), eq(products.createdBy, userId)));
      return orderCount + productCount;
    });
    if (created > 0) {
      throw new ServiceError(
        `They have Orders or Products on record in ${m.storeName} — revoke their access instead of deleting them.`,
      );
    }
  }

  const [{ n: impersonationCount }] = await db
    .select({ n: count() })
    .from(impersonationEvents)
    .where(eq(impersonationEvents.targetUserId, userId));
  if (impersonationCount > 0) {
    throw new ServiceError("They have impersonation history on record — revoke their access instead of deleting them.");
  }

  await db.delete(users).where(eq(users.id, userId));
  return { email: target.email };
}
