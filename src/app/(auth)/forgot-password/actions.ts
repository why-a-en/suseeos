"use server";

import { requestPasswordReset } from "@/lib/auth";

export type ForgotPasswordState = { error?: string; sentTo?: string } | undefined;

// Deliberately loose — only enough to keep obvious typos from silently
// "succeeding". Whether the address has an account is never revealed here.
const LOOKS_LIKE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function forgotPasswordAction(
  _prev: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!LOOKS_LIKE_EMAIL.test(email)) return { error: "Enter the email address you sign in with." };

  await requestPasswordReset(email);
  // Same answer for every address — see requestPasswordReset.
  return { sentTo: email };
}
