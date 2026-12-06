"use client";

import { useActionState } from "react";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { Button } from "@/components/ui/button";
import { changePasswordAction } from "./actions";

export function ChangePasswordForm({ forced }: { forced: boolean }) {
  const [state, formAction, pending] = useActionState(changePasswordAction, undefined);

  return (
    <form action={formAction} className="grid gap-4">
      <Field label={forced ? "Temporary password" : "Current password"} required>
        <PasswordInput name="currentPassword" autoComplete="current-password" placeholder="••••••••" />
      </Field>
      <Field label="New password" required hint="At least 8 characters.">
        <PasswordInput name="newPassword" autoComplete="new-password" placeholder="••••••••" />
      </Field>
      <Field label="Confirm new password" required>
        <PasswordInput name="confirmPassword" autoComplete="new-password" placeholder="••••••••" />
      </Field>
      {state?.error && <p className="font-ui text-small text-danger">{state.error}</p>}
      <Button full type="submit" disabled={pending}>
        {pending ? "Saving…" : "Change password"}
      </Button>
    </form>
  );
}
