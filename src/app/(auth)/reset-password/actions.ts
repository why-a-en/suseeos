"use server";

import { redirect } from "next/navigation";
import { resetPasswordWithToken } from "@/lib/auth";

export type ResetPasswordState = { error?: string } | undefined;

export async function resetPasswordAction(
  _prev: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const token = String(formData.get("token") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!token) return { error: "This reset link is incomplete. Open it again from your email." };
  if (newPassword.length < 8) return { error: "Password must be at least 8 characters." };
  if (newPassword !== confirmPassword) return { error: "The two passwords don't match." };

  const result = await resetPasswordWithToken(token, newPassword);
  if (!result.ok) return { error: result.error };

  // Outside any try/catch — redirect signals by throwing. Every session was
  // just revoked, this browser's included, so they sign in fresh — with the
  // email prefilled, so autofill can't put a different saved account there.
  redirect(`/login?reset=1&email=${encodeURIComponent(result.email)}`);
}
