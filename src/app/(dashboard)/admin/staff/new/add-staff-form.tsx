"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ScrollBody } from "@/components/ui/screen";
import { SectionHeader } from "@/components/ui/section-header";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useEmailCheck } from "@/lib/use-email-check";
import { canInvite, InviteeStatusLine } from "@/components/invitee-status";
import type { AppRole } from "@/services/types";
import { RoleChoice } from "../role-choice";
import { addStaffAction, checkStaffEmailAction } from "../actions";

/** Invite a teammate. Was a Sheet over the Staff list; a page now, like
 *  every other "add" in the app.
 *
 *  The sheet used to end on a confirmation panel ("we've sent an invitation
 *  to…") because it had nowhere else to go. A page doesn't need one: the
 *  invitation lands in the list's own Invited filter, which is a more
 *  durable confirmation than a screen you dismiss, so this routes back
 *  there with a toast instead. */
export function AddStaffForm({
  onSent,
  header,
  footer,
}: {
  /** Replaces the default "back to the Staff list" — the /welcome flow stays
   *  on its step so the Admin can invite several people in a row. The form
   *  clears itself for the next address either way. */
  onSent?: (email: string) => void;
  /** Extra content inside the scroll area, above the form / below it. */
  header?: ReactNode;
  footer?: ReactNode;
} = {}) {
  const router = useRouter();
  const [role, setRole] = useState<AppRole>("support_agent");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const emailCheck = useEmailCheck(checkStaffEmailAction);
  // Only once the check has answered for the address in the field —
  // useEmailCheck clears `result` on every keystroke.
  const invitee = emailCheck.status === "valid" ? emailCheck.result?.invitee : undefined;
  const sendable = invitee !== undefined && canInvite(invitee);

  function handleSubmit(formData: FormData) {
    setError(null);
    startTransition(async () => {
      const result = await addStaffAction(undefined, formData);
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success(`Invitation sent to ${result.invitedEmail}.`);
      if (onSent) {
        emailCheck.setValue("");
        onSent(result.invitedEmail ?? "");
      } else {
        router.push("/admin/staff");
      }
    });
  }

  return (
    <ScrollBody>
      {header}
      <form action={handleSubmit}>
        <div className="grid gap-4 px-5 pt-4">
          <Field
            label="Email"
            required
            hint={emailCheck.status === "checking" ? "Checking…" : undefined}
            error={emailCheck.status === "invalid" ? emailCheck.error : undefined}
          >
            <Input
              name="email"
              type="email"
              autoComplete="off"
              icon="at-sign"
              placeholder="name@example.com"
              value={emailCheck.value}
              onChange={(e) => emailCheck.setValue(e.target.value)}
              invalid={emailCheck.status === "invalid" || (invitee !== undefined && !sendable)}
              className={cn(emailCheck.status === "checking" && "ds-working")}
            />
            {invitee && <InviteeStatusLine status={invitee} memberHref={(id) => `/admin/staff/${id}`} />}
          </Field>
        </div>

        <SectionHeader>Role</SectionHeader>
        <RoleChoice value={role} onChange={setRole} disabled={pending} />
        <input type="hidden" name="role" value={role} />

        <div className="grid gap-2 px-5 pt-5 pb-8">
          {error && <p className="font-ui text-small text-danger">{error}</p>}
          {/* Can't submit an address that hasn't cleared the live check, or
              one it says can't be invited. */}
          <Button full type="submit" icon="user-plus" disabled={pending || !sendable}>
            {pending ? "Sending…" : invitee?.kind === "invited" ? "Resend invitation" : "Send invitation"}
          </Button>
          <p className="font-ui text-small text-text-faint">
            No password is issued here — they choose their own, or use the one they already have.
          </p>
        </div>
      </form>
      {footer}
    </ScrollBody>
  );
}
