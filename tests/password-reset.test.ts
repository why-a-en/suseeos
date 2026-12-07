import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { auth } from "@/lib/auth/config";
import { hashPassword } from "@/lib/auth/hash";
import { accounts, sessions, users, verifications } from "@/db/schema";
import { sendPasswordResetEmail } from "@/lib/email/send";
import { passwordResetEmail, requestPasswordReset, resetPasswordWithToken } from "@/lib/auth";

// Coverage for docs/adr/0008-self-service-password-reset.md. The email
// module is mocked globally (tests/setup.ts), so the token is read back off
// the URL the mock was handed — the same link the real email would carry.

const TAG = `reset-${Date.now()}`;
const EMAIL = `${TAG}@reset.test`;
const OLD_PASSWORD = "password123";
const NEW_PASSWORD = "brand-new-pass-456";

let userId: string;
const sendMock = vi.mocked(sendPasswordResetEmail);

async function canSignIn(password: string): Promise<boolean> {
  try {
    await auth.api.signInEmail({ body: { email: EMAIL, password } });
    return true;
  } catch {
    return false;
  }
}

function tokenFromLastEmail(): string {
  const url = new URL(sendMock.mock.calls.at(-1)![0].url);
  expect(url.pathname).toBe("/reset-password");
  return url.searchParams.get("token")!;
}

/** Ages every reset token for this user past the one-per-minute cooldown,
 *  so a test can ask again without sleeping. */
async function expireCooldown() {
  await db
    .update(verifications)
    .set({ createdAt: new Date(Date.now() - 5 * 60 * 1000) })
    .where(eq(verifications.value, userId));
}

beforeAll(async () => {
  const [user] = await db
    .insert(users)
    .values({ name: `${TAG} user`, email: EMAIL, mustChangePassword: true })
    .returning({ id: users.id });
  userId = user.id;
  await db.insert(accounts).values({
    issuer: "local:credential",
    accountId: user.id,
    providerId: "credential",
    userId: user.id,
    password: await hashPassword(OLD_PASSWORD),
  });
});

beforeEach(() => {
  sendMock.mockClear();
});

afterAll(async () => {
  await db.delete(verifications).where(eq(verifications.value, userId));
  await db.delete(sessions).where(eq(sessions.userId, userId));
  await db.delete(accounts).where(eq(accounts.userId, userId));
  await db.delete(users).where(eq(users.id, userId));
});

describe("requesting a reset", () => {
  it("emails a one-time /reset-password link to an existing account", async () => {
    await requestPasswordReset(EMAIL);

    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0].to).toBe(EMAIL);
    expect(await passwordResetEmail(tokenFromLastEmail())).toBe(EMAIL);
  });

  it("sends nothing, and doesn't throw, for an address with no account", async () => {
    await expect(requestPasswordReset(`nobody-${TAG}@reset.test`)).resolves.toBeUndefined();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("sends at most one email per account per minute", async () => {
    // The first test's request is still inside the window.
    await requestPasswordReset(EMAIL);
    expect(sendMock).not.toHaveBeenCalled();

    await expireCooldown();
    await requestPasswordReset(EMAIL);
    expect(sendMock).toHaveBeenCalledTimes(1);
  });
});

describe("using the link", () => {
  it("rejects a token that was never issued", async () => {
    expect(await passwordResetEmail("not-a-real-token")).toBeNull();
    const result = await resetPasswordWithToken("not-a-real-token", NEW_PASSWORD, new Headers());
    expect(result.ok).toBe(false);
  });

  it("sets the new password, signs out everywhere, clears the forced change, and burns the token", async () => {
    await expireCooldown();
    await requestPasswordReset(EMAIL);
    const token = tokenFromLastEmail();

    // A live session that the reset must revoke.
    await auth.api.signInEmail({ body: { email: EMAIL, password: OLD_PASSWORD } });
    const before = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId));
    expect(before.length).toBeGreaterThan(0);

    const result = await resetPasswordWithToken(token, NEW_PASSWORD, new Headers());
    // The account it reset, so /login can be prefilled with it.
    expect(result).toEqual({ ok: true, email: EMAIL });
    expect(await db.select().from(sessions).where(eq(sessions.userId, userId))).toEqual([]);

    expect(await canSignIn(NEW_PASSWORD)).toBe(true);
    expect(await canSignIn(OLD_PASSWORD)).toBe(false);

    const [user] = await db.select({ must: users.mustChangePassword }).from(users).where(eq(users.id, userId));
    expect(user.must).toBe(false);

    // Single use.
    expect(await passwordResetEmail(token)).toBeNull();
    expect((await resetPasswordWithToken(token, "another-pass-789", new Headers())).ok).toBe(false);
    expect(await canSignIn(NEW_PASSWORD)).toBe(true);
  });
});
