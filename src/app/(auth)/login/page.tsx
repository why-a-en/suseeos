import Link from "next/link";
import { redirect } from "next/navigation";
import { signedInHome } from "@/lib/auth";
import { Logo } from "@/components/ui/logo";
import { InstallBanner } from "@/components/install-banner";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string; email?: string }>;
}) {
  // Real validation (resolveSession), not cookie presence — see src/proxy.ts
  // for why that distinction is what stops this from looping. A signed-in
  // operator lands on /platform, a tenant on /.
  const home = await signedInHome();
  if (home) redirect(home);

  // Set by /reset-password after a successful reset: `email` is the account
  // just reset, prefilled so the browser can't autofill another one. Only a
  // convenience — never trusted for anything.
  const { reset, email } = await searchParams;

  return (
    <main className="ds-grain-surface flex min-h-full flex-1 flex-col items-center bg-surface-page p-4">
      {/* Pinned to the top, form stays centred in the space below. Renders
          nothing on desktop or once installed, leaving the layout as before. */}
      <InstallBanner className="mx-0 mt-0 w-full max-w-[360px]" />
      <div className="flex w-full max-w-[360px] flex-1 flex-col justify-center space-y-6">
        <div className="space-y-1">
          <Logo size={32} wordmark />
          <p className="font-ui text-small text-text-muted">Order and product coordination.</p>
        </div>
        {reset === "1" && (
          <p className="font-ui text-small text-text-body">
            Password updated. Sign in with your new password.
          </p>
        )}
        <LoginForm defaultEmail={email} />
        <Link
          href="/forgot-password"
          className="ds-nav-link block text-center font-ui text-small text-text-muted"
        >
          Forgot password?
        </Link>
      </div>
    </main>
  );
}
