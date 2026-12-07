import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { invitations, members, organizations, users } from "@/db/schema";
import { emailHasAccount, lookupInvitee } from "@/services/invitee";
import { createStore, inviteStoreAdmin, resendPlatformInvitation } from "@/services/platform";
import { ServiceError } from "@/services/types";
import { PLATFORM_ADMIN_ROLE } from "@/lib/auth/platform-admins";

// The pre-send check behind every invitation form: Add staff, Create Store
// and Invite Admin (src/services/invitee.ts). Each address below is set up
// to land in exactly one status.

const TAG = `invitee-${Date.now()}`;
const email = (label: string) => `${TAG}-${label}@invitee.test`;

let storeId: string;
let otherStoreId: string;
let inviterId: string;
let operatorId: string;
let elsewhereId: string;
let memberId: string;
let memberMembershipId: string;
const extraStoreIds: string[] = [];

beforeAll(async () => {
  const [inviter] = await db
    .insert(users)
    .values({ name: `${TAG} inviter`, email: email("inviter") })
    .returning({ id: users.id });
  inviterId = inviter.id;

  const [operator] = await db
    .insert(users)
    .values({ name: `${TAG} operator`, email: email("operator"), role: PLATFORM_ADMIN_ROLE })
    .returning({ id: users.id });
  operatorId = operator.id;

  const [store, other] = await db
    .insert(organizations)
    .values([
      { name: `${TAG}-store`, slug: `${TAG}-store` },
      { name: `${TAG}-other`, slug: `${TAG}-other` },
    ])
    .returning({ id: organizations.id });
  storeId = store.id;
  otherStoreId = other.id;

  // A member of the *other* Store only — "existing" from this Store's side.
  const [elsewhere] = await db
    .insert(users)
    .values({ name: `${TAG} elsewhere`, email: email("elsewhere") })
    .returning({ id: users.id });
  elsewhereId = elsewhere.id;
  await db.insert(members).values({ organizationId: otherStoreId, userId: elsewhereId, role: "supplier" });

  // A member of this Store.
  const [member] = await db
    .insert(users)
    .values({ name: `${TAG} member`, email: email("member") })
    .returning({ id: users.id });
  memberId = member.id;
  const [membership] = await db
    .insert(members)
    .values({ organizationId: storeId, userId: memberId, role: "supplier" })
    .returning({ id: members.id });
  memberMembershipId = membership.id;

  // A pending invitation to this Store, for an address with no account.
  await db.insert(invitations).values({
    organizationId: storeId,
    email: email("invited"),
    role: "support_agent",
    inviterId,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
});

afterAll(async () => {
  const stores = [storeId, otherStoreId, ...extraStoreIds];
  await db.delete(invitations).where(inArray(invitations.organizationId, stores));
  await db.delete(members).where(inArray(members.organizationId, stores));
  await db.delete(organizations).where(inArray(organizations.id, stores));
  await db.delete(users).where(inArray(users.id, [inviterId, operatorId, elsewhereId, memberId]));
});

describe("lookupInvitee", () => {
  it("says new for an address with no account", async () => {
    expect(await lookupInvitee(db, { organizationId: storeId, email: email("nobody") })).toEqual({ kind: "new" });
  });

  it("says existing for an account in another Store, and names neither", async () => {
    expect(await lookupInvitee(db, { organizationId: storeId, email: email("elsewhere") })).toEqual({
      kind: "existing",
    });
  });

  it("says member, with the role and membership, for someone already in this Store", async () => {
    expect(await lookupInvitee(db, { organizationId: storeId, email: email("member") })).toEqual({
      kind: "member",
      role: "supplier",
      memberId: memberMembershipId,
    });
  });

  it("says invited for a pending invitation to this Store", async () => {
    const status = await lookupInvitee(db, { organizationId: storeId, email: email("invited") });
    expect(status).toMatchObject({ kind: "invited", role: "support_agent", hasAccount: false });
  });

  it("ignores a pending invitation to a different Store", async () => {
    expect(await lookupInvitee(db, { organizationId: otherStoreId, email: email("invited") })).toEqual({
      kind: "new",
    });
  });

  it("says operator for a Platform Admin, ahead of everything else", async () => {
    expect(await lookupInvitee(db, { organizationId: storeId, email: email("operator") })).toEqual({
      kind: "operator",
    });
    expect(await lookupInvitee(db, { organizationId: null, email: email("operator") })).toEqual({
      kind: "operator",
    });
  });

  it("with no Store yet, only distinguishes new from existing", async () => {
    expect(await lookupInvitee(db, { organizationId: null, email: email("member") })).toEqual({ kind: "existing" });
    expect(await lookupInvitee(db, { organizationId: null, email: email("nobody") })).toEqual({ kind: "new" });
  });

  it("matches regardless of case", async () => {
    expect(await lookupInvitee(db, { organizationId: storeId, email: email("member").toUpperCase() })).toMatchObject({
      kind: "member",
    });
  });
});

describe("emailHasAccount", () => {
  it("is true only for a registered address", async () => {
    expect(await emailHasAccount(db, email("elsewhere"))).toBe(true);
    expect(await emailHasAccount(db, email("nobody"))).toBe(false);
  });
});

describe("platform invitations", () => {
  it("createStore refuses a Platform Admin's address and creates nothing", async () => {
    await expect(
      createStore({ storeName: `${TAG}-op-store`, adminEmail: email("operator"), invitedById: inviterId }),
    ).rejects.toBeInstanceOf(ServiceError);
    const [made] = await db.select().from(organizations).where(eq(organizations.slug, `${TAG}-op-store`));
    expect(made).toBeUndefined();
  });

  it("createStore reports whether the Admin already has an account", async () => {
    const fresh = await createStore({
      storeName: `${TAG}-fresh`,
      adminEmail: email("fresh-admin"),
      invitedById: inviterId,
    });
    extraStoreIds.push(fresh.storeId);
    expect(fresh.hasAccount).toBe(false);

    const known = await createStore({
      storeName: `${TAG}-known`,
      adminEmail: email("elsewhere"),
      invitedById: inviterId,
    });
    extraStoreIds.push(known.storeId);
    expect(known.hasAccount).toBe(true);
  });

  it("inviteStoreAdmin and resendPlatformInvitation report it too", async () => {
    const invited = await inviteStoreAdmin({ storeId, email: email("elsewhere"), invitedById: inviterId });
    expect(invited.hasAccount).toBe(true);

    const resent = await resendPlatformInvitation(invited.invitationId, inviterId);
    expect(resent.hasAccount).toBe(true);
  });
});
