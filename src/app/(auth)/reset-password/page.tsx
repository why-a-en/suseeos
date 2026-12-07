import Link from "next/link";
import { passwordResetEmail } from "@/lib/auth";
import { Logo } from "@/components/ui/logo";
import { Button } from "@/components/ui/button";
import { ResetPasswordForm } from "./reset-password-form";

// Reached from the link in sendPasswordResetEmail — `?token=` is the
// one-time reset token (docs/adr/0008-self-service-password-reset.md).
// Public (src/proxy.ts): they're here because they can't sign in. Checking
// the token before showing the form means an expired link says so now,
// not after they've typed a new password twice; the action re-checks it.
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = "" } = await searchParams;
  const email = await passwordResetEmail(token);

  return (
    <main className="ds-grain-surface flex min-h-full flex-1 items-center justify-center bg-surface-page p-4">
      <div className="w-full max-w-[360px] space-y-6">
        <div className="space-y-1">
          <Logo size={32} wordmark />
          <p className="font-ui text-small text-text-muted">Choose a new password.</p>
        </div>

        {email ? (
          <>
            <p className="font-ui text-small text-text-muted">
              You&rsquo;re choosing a new password for{" "}
              <span className="break-all text-text-strong">{email}</span>. This changes it for every
              store you belong to, and signs you out on every device.
            </p>
            <ResetPasswordForm token={token} email={email} />
          </>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="font-ui text-body-strong text-text-strong">This link isn&rsquo;t valid.</p>
              <p className="font-ui text-small text-text-muted">
                Reset links work once and expire after 1 hour. Ask for a new one.
              </p>
            </div>
            <Link href="/forgot-password">
              <Button full icon="inbox">
                Send a new link
              </Button>
            </Link>
          </div>
        )}

        <Link href="/login" className="ds-nav-link block text-center font-ui text-small text-text-muted">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
