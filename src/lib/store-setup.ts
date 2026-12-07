import { and, eq, gt, ne } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db/client";
import { invitations, members, products } from "@/db/schema";
import type { withCurrentOrganization } from "@/lib/tenancy";

type Ctx = Parameters<Parameters<typeof withCurrentOrganization>[0]>[0];

/**
 * The two things a brand-new Store needs before it can take an Order:
 * someone to work it, and something to sell. Shared by the /welcome flow an
 * Admin lands on after accepting their invitation and the "Set up your
 * store" card on Home that picks up whatever they skipped there.
 *
 * Both are read from real data rather than remembered — a step counts as
 * done however it got done (from the checklist, the Staff screen, or another
 * Admin), so the card can never claim something is missing that isn't.
 */
export interface StoreSetup {
  /** Anyone else on the team, joined or still invited. */
  hasStaff: boolean;
  hasProducts: boolean;
}

export async function getStoreSetup({ tx, organizationId, userId }: Ctx): Promise<StoreSetup> {
  const [[otherMember], [product]] = await Promise.all([
    tx
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.organizationId, organizationId), ne(members.userId, userId)))
      .limit(1),
    tx.select({ id: products.id }).from(products).where(eq(products.organizationId, organizationId)).limit(1),
  ]);

  // invitations has no RLS (it must be readable pre-auth, see db/schema.ts),
  // so it's read outside the scoped transaction, filtered by Store here.
  let hasStaff = Boolean(otherMember);
  if (!hasStaff) {
    const [pending] = await db
      .select({ id: invitations.id })
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, organizationId),
          eq(invitations.status, "pending"),
          gt(invitations.expiresAt, new Date()),
        ),
      )
      .limit(1);
    hasStaff = Boolean(pending);
  }

  return { hasStaff, hasProducts: Boolean(product) };
}

/** Per Store, per device. Dismissing is "stop nagging me", not a fact about
 *  the Store, so it doesn't earn a column — and the card disappears on its
 *  own once both steps are done anyway. */
function dismissedCookie(organizationId: string): string {
  return `setup-dismissed-${organizationId}`;
}

export async function isSetupDismissed(organizationId: string): Promise<boolean> {
  return (await cookies()).has(dismissedCookie(organizationId));
}

/** Server Functions only — cookies can't be written while rendering. */
export async function dismissSetup(organizationId: string): Promise<void> {
  (await cookies()).set(dismissedCookie(organizationId), "1", {
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}
