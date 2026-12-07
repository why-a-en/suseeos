"use client";

import { useActionState } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { forgotPasswordAction } from "./actions";

export function ForgotPasswordForm({ defaultEmail }: { defaultEmail: string }) {
  const [state, formAction, pending] = useActionState(forgotPasswordAction, undefined);

  // Worded so it's true whether or not the address has an account — the
  // screen must never reveal which.
  if (state?.sentTo) {
    return (
      <div className="space-y-4">
        <p className="font-ui text-body-strong text-text-strong">Check your email</p>
        <p className="font-ui text-small text-text-muted">
          If <span className="text-text-body">{state.sentTo}</span> has a SuSeeOS account, we&rsquo;ve
          sent it a link to choose a new password. The link expires in 1 hour. Nothing there? Check
          spam, or wait a minute and ask again.
        </p>
      </div>
    );
  }

  return (
    <form action={formAction} className="grid gap-4">
      <p className="font-ui text-small text-text-muted">
        Enter the email you sign in with. We&rsquo;ll send you a link to choose a new password.
      </p>
      <Field label="Email" required>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          icon="at-sign"
          placeholder="you@example.com"
          defaultValue={defaultEmail}
        />
      </Field>
      {state?.error && <p className="font-ui text-small text-danger">{state.error}</p>}
      <Button full type="submit" disabled={pending} icon="inbox">
        {pending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}
