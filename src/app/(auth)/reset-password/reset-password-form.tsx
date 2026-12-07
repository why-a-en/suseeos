"use client";

import { useActionState } from "react";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { Button } from "@/components/ui/button";
import { resetPasswordAction } from "./actions";

export function ResetPasswordForm({ token, email }: { token: string; email: string }) {
  const [state, formAction, pending] = useActionState(resetPasswordAction, undefined);

  return (
    <form action={formAction} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      {/* Tells the browser's password manager whose password this is, so it
          saves the new one against this account — not as a nameless entry
          that leaves /login autofilling a different account it already
          knows. A real (if hidden) username field, not type=hidden:
          password managers ignore those. */}
      <input
        type="email"
        name="username"
        autoComplete="username"
        value={email}
        readOnly
        hidden
        tabIndex={-1}
        aria-hidden
      />
      <Field label="New password" required hint="At least 8 characters.">
        <PasswordInput name="newPassword" autoComplete="new-password" placeholder="••••••••" />
      </Field>
      <Field label="Confirm new password" required>
        <PasswordInput name="confirmPassword" autoComplete="new-password" placeholder="••••••••" />
      </Field>
      {state?.error && <p className="font-ui text-small text-danger">{state.error}</p>}
      <Button full type="submit" disabled={pending} icon="lock">
        {pending ? "Saving…" : "Set new password"}
      </Button>
    </form>
  );
}
