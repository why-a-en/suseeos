"use server";

import { redirect } from "next/navigation";
import { acceptInvitationAsCurrentUser, acceptInvitationAsNewUser, getInvitationForAccept } from "@/lib/auth";

/** Where a freshly-accepted member lands. An Admin is starting to run a
 *  Store, so they get the /welcome setup flow (invite staff, add products);
 *  everyone else goes straight to their role's own landing screen. Read
 *  before accepting — the invitation is no longer "pending" afterwards. */
async function landingFor(token: string): Promise<string> {
  const invitation = await getInvitationForAccept(token);
  return invitation?.role === "admin" ? "/welcome" : "/";
}

export type AcceptState = { error?: string } | undefined;

/**
 * The invitee has no account yet. signUpEmail (inside
 * acceptInvitationAsNewUser) fails outright if the email turns out to
 * already be registered — the page only offers this form when
 * `!invitation.hasAccount`, so that's a stale-page race, not the common
 * case, and surfaces as this function's ordinary error message.
 */
export async function acceptAsNewUserAction(
  _prev: AcceptState,
  formData: FormData,
): Promise<AcceptState> {
  const token = String(formData.get("token") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!token) return { error: "Missing invitation." };
  if (!name) return { error: "Name is required." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (password !== confirmPassword) return { error: "The two passwords don't match." };

  const landing = await landingFor(token);
  try {
    await acceptInvitationAsNewUser(token, { name, password });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Couldn't accept the invitation." };
  }
  redirect(landing);
}

/** The invitee is already signed in as the invited address — the page only
 *  offers this when the two match, so no name/password to collect. */
export async function acceptAsCurrentUserAction(
  _prev: AcceptState,
  formData: FormData,
): Promise<AcceptState> {
  const token = String(formData.get("token") ?? "");
  if (!token) return { error: "Missing invitation." };

  const landing = await landingFor(token);
  try {
    await acceptInvitationAsCurrentUser(token);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Couldn't accept the invitation." };
  }
  redirect(landing);
}
