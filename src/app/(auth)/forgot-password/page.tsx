import Link from "next/link";
import { Logo } from "@/components/ui/logo";
import { ForgotPasswordForm } from "./forgot-password-form";

// Public, like /login (src/proxy.ts) — the whole point is that they can't
// sign in. `?email=` prefills the field when we already know it (the
// invitation screen's "Forgot your password?" link passes the invited
// address); it's only a convenience, never trusted for anything.
export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const { email } = await searchParams;

  return (
    <main className="ds-grain-surface flex min-h-full flex-1 items-center justify-center bg-surface-page p-4">
      <div className="w-full max-w-[360px] space-y-6">
        <div className="space-y-1">
          <Logo size={32} wordmark />
          <p className="font-ui text-small text-text-muted">Reset your password.</p>
        </div>

        <ForgotPasswordForm defaultEmail={email ?? ""} />

        <Link href="/login" className="ds-nav-link block text-center font-ui text-small text-text-muted">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
