import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db, withOrganizationScope } from "@/db/client";
import { accounts, customers, invitations, members, organizations, users } from "@/db/schema";
import {
  cancelPlatformInvitation,
  createStore,
  deletePlatformUser,
  deleteStore,
  getStoreDetail,
  inviteStoreAdmin,
  listStores,
  makeStoreAdmin,
  resendPlatformInvitation,
  resetOperatorPassword,
  revokeStoreAccess,
} from "@/services/platform";
import { ServiceError } from "@/services/types";
import { auth } from "@/lib/auth/config";
import { isPlatformAdmin, PLATFORM_ADMIN_ROLE } from "@/lib/auth/platform-admins";
import { verifyPassword } from "@/lib/auth/hash";

// Phase 4 of docs/plans/store-as-tenant.md: pending-invite management for
// the operator console. createStore/getStoreDetail's own coverage predates
// this file — this is just the new resend/cancel surface, direct DB writes
// rather than through the org plugin for the same reason createStore itself
// is (a Platform Admin has no membership anywhere to run
// auth.api.createInvitation/cancelInvitation against).

const TAG = `platform-${Date.now()}`;

let operatorId: string;
const storeIds: string[] = [];

beforeAll(async () => {
  const [operator] = await db
    .insert(users)
    .values({ name: `${TAG} operator`, email: `${TAG}-operator@platform.test` })
    .returning({ id: users.id });
  operatorId = operator.id;
});

afterAll(async () => {
  if (storeIds.length > 0) {
    await db.delete(invitations).where(inArray(invitations.organizationId, storeIds));
    await db.delete(organizations).where(inArray(organizations.id, storeIds));
  }
  await db.delete(users).where(eq(users.id, operatorId));
});

async function freshStore(label: string) {
  const created = await createStore({
    storeName: `${TAG}-${label}`,
    adminEmail: `${TAG}-${label}-admin@platform.test`,
    invitedById: operatorId,
  });
  storeIds.push(created.storeId);
  return created;
}

describe("listStores", () => {
  it("names the invited Admin until someone has joined", async () => {
    const created = await freshStore("list-invited");
    const store = (await listStores()).find((s) => s.id === created.storeId);
    expect(store).toMatchObject({
      memberCount: 0,
      pendingInvitations: 1,
      admin: null,
      adminInvite: { id: created.invitationId, email: created.adminEmail },
    });
    expect(store!.nextInviteExpiresAt).toBeInstanceOf(Date);
  });

  it("still offers an expired invitation to resend, without counting it", async () => {
    const created = await freshStore("list-expired");
    await db
      .update(invitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invitations.id, created.invitationId));
    const store = (await listStores()).find((s) => s.id === created.storeId);
    expect(store).toMatchObject({
      pendingInvitations: 0,
      nextInviteExpiresAt: null,
      adminInvite: { id: created.invitationId },
    });
  });

  it("names the Admin once they've joined", async () => {
    const created = await freshStore("list-joined");
    const email = `${TAG}-list-joined@platform.test`;
    const [user] = await db.insert(users).values({ name: "Joined Admin", email }).returning({ id: users.id });
    try {
      await db.insert(members).values({ organizationId: created.storeId, userId: user.id, role: "admin" });
      const store = (await listStores()).find((s) => s.id === created.storeId);
      expect(store).toMatchObject({ memberCount: 1, admin: { name: "Joined Admin", email } });
    } finally {
      await db.delete(users).where(eq(users.id, user.id));
    }
  });
});

describe("getStoreDetail", () => {
  it("lists the invitation createStore just issued as pending", async () => {
    const created = await freshStore("detail");
    const detail = await getStoreDetail(created.storeId);
    expect(detail!.pendingInvitations).toHaveLength(1);
    expect(detail!.pendingInvitations[0]).toMatchObject({
      id: created.invitationId,
      email: created.adminEmail,
      role: "admin",
    });
  });

  it("says canDelete while nothing but the invitation exists", async () => {
    const created = await freshStore("candelete-empty");
    const detail = await getStoreDetail(created.storeId);
    expect(detail!.canDelete).toBe(true);
  });

  it("says !canDelete once the Store has a Customer on record", async () => {
    const created = await freshStore("candelete-customer");
    await withOrganizationScope(created.storeId, (tx) =>
      tx.insert(customers).values({ organizationId: created.storeId, name: "Test Customer", phone: "0922222222" }),
    );
    const detail = await getStoreDetail(created.storeId);
    expect(detail!.canDelete).toBe(false);

    // So the shared afterAll's plain organizations delete doesn't trip the
    // FK — customers.organizationId has no onDelete (ADR-0002's recorded
    // gap, which deleteStore below only closes for the empty case).
    await withOrganizationScope(created.storeId, (tx) =>
      tx.delete(customers).where(eq(customers.organizationId, created.storeId)),
    );
  });
});

describe("deleteStore", () => {
  it("deletes an empty Store — its pending invitation goes with it", async () => {
    const created = await freshStore("delete-empty");

    await deleteStore(created.storeId);
    storeIds.splice(storeIds.indexOf(created.storeId), 1); // already gone — afterAll shouldn't touch it

    const [org] = await db.select().from(organizations).where(eq(organizations.id, created.storeId));
    expect(org).toBeUndefined();
    const [invite] = await db.select().from(invitations).where(eq(invitations.id, created.invitationId));
    expect(invite).toBeUndefined();
  });

  it("refuses a Store with a Customer on record, and leaves it untouched", async () => {
    const created = await freshStore("delete-customer");
    await withOrganizationScope(created.storeId, (tx) =>
      tx.insert(customers).values({ organizationId: created.storeId, name: "Test Customer", phone: "0933333333" }),
    );

    await expect(deleteStore(created.storeId)).rejects.toThrow(ServiceError);

    const [org] = await db.select().from(organizations).where(eq(organizations.id, created.storeId));
    expect(org).toBeDefined();

    await withOrganizationScope(created.storeId, (tx) =>
      tx.delete(customers).where(eq(customers.organizationId, created.storeId)),
    );
  });

  it("refuses an id that doesn't exist", async () => {
    await expect(deleteStore("00000000-0000-0000-0000-000000000000")).rejects.toThrow(ServiceError);
  });
});

describe("resendPlatformInvitation", () => {
  it("cancels the old row and issues a fresh one for the same address", async () => {
    const created = await freshStore("resend");

    const resent = await resendPlatformInvitation(created.invitationId, operatorId);
    expect(resent.email).toBe(created.adminEmail);
    expect(resent.invitationId).not.toBe(created.invitationId);

    const [old] = await db.select().from(invitations).where(eq(invitations.id, created.invitationId));
    expect(old.status).toBe("cancelled");

    const [fresh] = await db.select().from(invitations).where(eq(invitations.id, resent.invitationId));
    expect(fresh.status).toBe("pending");
    expect(fresh.email).toBe(created.adminEmail);
    expect(fresh.organizationId).toBe(created.storeId);

    const detail = await getStoreDetail(created.storeId);
    expect(detail!.pendingInvitations.map((i) => i.id)).toEqual([resent.invitationId]);
  });

  it("refuses to resend one that's already been cancelled", async () => {
    const created = await freshStore("resend-twice");
    await resendPlatformInvitation(created.invitationId, operatorId);

    await expect(resendPlatformInvitation(created.invitationId, operatorId)).rejects.toThrow(
      ServiceError,
    );
  });
});

describe("cancelPlatformInvitation", () => {
  it("marks a pending invitation cancelled", async () => {
    const created = await freshStore("cancel");

    await cancelPlatformInvitation(created.invitationId);

    const [row] = await db.select().from(invitations).where(eq(invitations.id, created.invitationId));
    expect(row.status).toBe("cancelled");

    const detail = await getStoreDetail(created.storeId);
    expect(detail!.pendingInvitations).toHaveLength(0);
  });

  it("is a no-op against an invitation that isn't pending", async () => {
    const created = await freshStore("cancel-twice");
    await cancelPlatformInvitation(created.invitationId);

    // No throw — cancelling something already cancelled just does nothing.
    await expect(cancelPlatformInvitation(created.invitationId)).resolves.toBeUndefined();
  });
});

// ADR-0007: users.role = PLATFORM_ADMIN_ROLE replaces PLATFORM_ADMIN_USER_IDS.
describe("isPlatformAdmin", () => {
  it("is true only for the exact platform-admin role value", () => {
    expect(isPlatformAdmin(PLATFORM_ADMIN_ROLE)).toBe(true);
  });

  it("is false for every other role, including nullish and near-miss values", () => {
    expect(isPlatformAdmin("admin")).toBe(false); // members.role's "admin" — a different axis entirely
    expect(isPlatformAdmin("user")).toBe(false); // the admin plugin's own default role
    expect(isPlatformAdmin(null)).toBe(false);
    expect(isPlatformAdmin(undefined)).toBe(false);
    expect(isPlatformAdmin("")).toBe(false);
  });
});

describe("resetOperatorPassword", () => {
  const opTag = `platform-reset-${Date.now()}`;
  const opEmail = `${opTag}@platform.test`;
  let realOperatorId: string;
  let plainUserId: string;

  beforeAll(async () => {
    // A real operator: through better-auth so it has an actual credential
    // account, the same way scripts/add-platform-admin.mts creates one.
    await auth.api.signUpEmail({ body: { email: opEmail, password: "original-password-123", name: "Reset Target" } });
    const [op] = await db
      .update(users)
      .set({ role: PLATFORM_ADMIN_ROLE })
      .where(eq(users.email, opEmail))
      .returning({ id: users.id });
    realOperatorId = op.id;

    // An ordinary (non-operator) user, to prove the target-must-be-an-
    // operator guard actually guards something.
    const [plain] = await db
      .insert(users)
      .values({ name: `${opTag} plain`, email: `${opTag}-plain@platform.test` })
      .returning({ id: users.id });
    plainUserId = plain.id;
  });

  afterAll(async () => {
    await db.delete(users).where(inArray(users.id, [realOperatorId, plainUserId]));
  });

  it("generates a new password, hashes it, and forces replacement on next sign-in", async () => {
    const result = await resetOperatorPassword(realOperatorId);
    expect(result.email).toBe(opEmail);

    const [account] = await db
      .select({ password: accounts.password })
      .from(accounts)
      .where(and(eq(accounts.userId, realOperatorId), eq(accounts.providerId, "credential")));
    // The new password actually verifies against the stored hash — not
    // just "some hash changed", but the exact one returned to the caller.
    expect(await verifyPassword(account.password!, result.temporaryPassword)).toBe(true);
    // And the old one no longer does.
    expect(await verifyPassword(account.password!, "original-password-123")).toBe(false);

    const [user] = await db
      .select({ mustChangePassword: users.mustChangePassword })
      .from(users)
      .where(eq(users.id, realOperatorId));
    expect(user.mustChangePassword).toBe(true);
  });

  it("refuses a target that isn't a Platform Admin", async () => {
    await expect(resetOperatorPassword(plainUserId)).rejects.toThrow(ServiceError);
  });

  it("refuses an id that doesn't exist", async () => {
    await expect(resetOperatorPassword("00000000-0000-0000-0000-000000000000")).rejects.toThrow(
      ServiceError,
    );
  });
});

// Adding / removing people from a Store from the operator console.
describe("Store membership from the console", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    if (userIds.length > 0) await db.delete(users).where(inArray(users.id, userIds));
  });

  async function person(label: string, role?: string) {
    const [u] = await db
      .insert(users)
      .values({ name: `${TAG} ${label}`, email: `${TAG}-${label}@platform.test`, role })
      .returning({ id: users.id, email: users.email });
    userIds.push(u.id);
    return u;
  }

  async function join(storeId: string, userId: string, role: "admin" | "support_agent") {
    await db.insert(members).values({ organizationId: storeId, userId, role });
  }

  async function roleIn(storeId: string, userId: string) {
    const [m] = await db
      .select({ role: members.role })
      .from(members)
      .where(and(eq(members.organizationId, storeId), eq(members.userId, userId)));
    return m?.role ?? null;
  }

  describe("inviteStoreAdmin", () => {
    it("writes a pending Admin invitation", async () => {
      const store = await freshStore("invite-admin");
      const invited = await inviteStoreAdmin({
        storeId: store.storeId,
        email: `  ${TAG}-second-admin@PLATFORM.test `,
        invitedById: operatorId,
      });
      expect(invited.email).toBe(`${TAG}-second-admin@platform.test`);

      const detail = await getStoreDetail(store.storeId);
      expect(detail!.pendingInvitations.find((i) => i.id === invited.invitationId)).toMatchObject({
        role: "admin",
        expired: false,
      });
    });

    it("replaces an earlier pending invitation to the same address", async () => {
      const store = await freshStore("invite-admin-again");
      const email = `${TAG}-twice@platform.test`;
      const first = await inviteStoreAdmin({ storeId: store.storeId, email, invitedById: operatorId });
      const second = await inviteStoreAdmin({ storeId: store.storeId, email, invitedById: operatorId });

      const [old] = await db.select().from(invitations).where(eq(invitations.id, first.invitationId));
      expect(old.status).toBe("cancelled");
      const detail = await getStoreDetail(store.storeId);
      expect(detail!.pendingInvitations.filter((i) => i.email === email).map((i) => i.id)).toEqual([
        second.invitationId,
      ]);
    });

    it("refuses someone already in the Store", async () => {
      const store = await freshStore("invite-member");
      const u = await person("invite-member-agent");
      await join(store.storeId, u.id, "support_agent");
      await expect(
        inviteStoreAdmin({ storeId: store.storeId, email: u.email, invitedById: operatorId }),
      ).rejects.toThrow(/already a member/);
    });

    it("refuses a Platform Admin's address", async () => {
      const store = await freshStore("invite-operator");
      const op = await person("invite-operator-op", PLATFORM_ADMIN_ROLE);
      await expect(
        inviteStoreAdmin({ storeId: store.storeId, email: op.email, invitedById: operatorId }),
      ).rejects.toThrow(ServiceError);
    });
  });

  describe("expired invitations", () => {
    it("still lists them, flagged expired, and they can be resent", async () => {
      const store = await freshStore("expired");
      await db
        .update(invitations)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(invitations.id, store.invitationId));

      const before = await getStoreDetail(store.storeId);
      expect(before!.pendingInvitations).toEqual([
        expect.objectContaining({ id: store.invitationId, expired: true }),
      ]);

      const resent = await resendPlatformInvitation(store.invitationId, operatorId);
      const after = await getStoreDetail(store.storeId);
      expect(after!.pendingInvitations).toEqual([
        expect.objectContaining({ id: resent.invitationId, expired: false }),
      ]);
    });
  });

  describe("makeStoreAdmin", () => {
    it("promotes a member to Admin", async () => {
      const store = await freshStore("promote");
      const u = await person("promote-agent");
      await join(store.storeId, u.id, "support_agent");
      await makeStoreAdmin({ storeId: store.storeId, userId: u.id });
      expect(await roleIn(store.storeId, u.id)).toBe("admin");
    });

    it("refuses someone who isn't a member", async () => {
      const store = await freshStore("promote-stranger");
      const u = await person("promote-stranger");
      await expect(makeStoreAdmin({ storeId: store.storeId, userId: u.id })).rejects.toThrow(ServiceError);
    });
  });

  describe("revokeStoreAccess", () => {
    it("removes the membership but keeps the account", async () => {
      const store = await freshStore("revoke");
      const admin = await person("revoke-admin");
      const agent = await person("revoke-agent");
      await join(store.storeId, admin.id, "admin");
      await join(store.storeId, agent.id, "support_agent");

      await revokeStoreAccess({ storeId: store.storeId, userId: agent.id });
      expect(await roleIn(store.storeId, agent.id)).toBeNull();
      const [still] = await db.select({ id: users.id }).from(users).where(eq(users.id, agent.id));
      expect(still).toBeDefined();
    });

    it("refuses to remove the last active Admin", async () => {
      const store = await freshStore("revoke-last");
      const admin = await person("revoke-last-admin");
      await join(store.storeId, admin.id, "admin");
      await expect(revokeStoreAccess({ storeId: store.storeId, userId: admin.id })).rejects.toThrow(
        /only active Admin/,
      );
      expect(await roleIn(store.storeId, admin.id)).toBe("admin");
    });

    it("allows removing an Admin once another exists", async () => {
      const store = await freshStore("revoke-second");
      const a = await person("revoke-second-a");
      const b = await person("revoke-second-b");
      await join(store.storeId, a.id, "admin");
      await join(store.storeId, b.id, "admin");
      await revokeStoreAccess({ storeId: store.storeId, userId: a.id });
      expect(await roleIn(store.storeId, a.id)).toBeNull();
    });
  });

  describe("deletePlatformUser", () => {
    it("deletes a user with nothing on record, memberships with them", async () => {
      const store = await freshStore("delete-user");
      const admin = await person("delete-user-admin");
      const agent = await person("delete-user-agent");
      await join(store.storeId, admin.id, "admin");
      await join(store.storeId, agent.id, "support_agent");

      await deletePlatformUser(agent.id);
      const [gone] = await db.select({ id: users.id }).from(users).where(eq(users.id, agent.id));
      expect(gone).toBeUndefined();
      expect(await roleIn(store.storeId, agent.id)).toBeNull();
    });

    it("refuses a Store's last active Admin", async () => {
      const store = await freshStore("delete-last-admin");
      const admin = await person("delete-last-admin");
      await join(store.storeId, admin.id, "admin");
      await expect(deletePlatformUser(admin.id)).rejects.toThrow(/only active Admin/);
    });

    it("refuses a Platform Admin", async () => {
      const op = await person("delete-operator", PLATFORM_ADMIN_ROLE);
      await expect(deletePlatformUser(op.id)).rejects.toThrow(ServiceError);
    });
  });
});
