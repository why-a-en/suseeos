import { Resend } from "resend";
import { render } from "react-email";
import { appBaseURL, isProductionDeployment } from "@/lib/app-url";
import { CredentialsEmail } from "./templates/credentials";
import { InvitationEmail } from "./templates/invitation";
import { PasswordResetEmail } from "./templates/password-reset";
import { LOGO_CID, LOGO_LOCKUP_LIGHT_PNG_BASE64 } from "./templates/logo";

// Outbound transactional mail, via Resend (docs/adr/0006-transactional-email.md).
// Three messages: an invitation link for someone joining a Store, a
// self-service "forgot password" link (ADR-0008), and (only on an
// Admin-initiated reset) a generated temporary password. Keep this module
// the single place that talks to Resend; the markup itself lives in
// src/lib/email/templates/ as React Email components — this file only
// renders one and hands the result to Resend.

const FROM = process.env.EMAIL_FROM ?? "SuSeeOS <support@suseeos.com>";

// The layout's own banner (templates/layout.tsx) only shows once the email
// is open — this catches it one step earlier, in the subject line itself,
// which is as far as an inbox list or a notification ever shows.
function subject(text: string): string {
  return isProductionDeployment() ? text : `[TEST] ${text}`;
}

let client: Resend | null = null;

// Lazily constructed so importing this file (in a build, a test, a script
// without the key) doesn't throw — only actually sending does.
function resend(): Resend {
  if (!client) {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new Error("RESEND_API_KEY is not set — cannot send email.");
    client = new Resend(key);
  }
  return client;
}

/** Renders a template element to both parts Resend wants. */
async function renderParts(node: React.ReactElement): Promise<{ html: string; text: string }> {
  const [html, text] = await Promise.all([render(node), render(node, { plainText: true })]);
  return { html, text };
}

// Both templates reference the logo via `cid:${LOGO_CID}` (templates/logo.ts
// explains why it's an inline attachment rather than a URL or a data URI) —
// every send needs this attached, so it's built once here.
const LOGO_ATTACHMENT = {
  content: LOGO_LOCKUP_LIGHT_PNG_BASE64,
  filename: "suseeos-logo.png",
  contentType: "image/png",
  contentId: LOGO_CID,
};

/**
 * Delivers a generated temporary password after an Admin reset it — the
 * only credential this app still issues rather than lets someone choose
 * (docs/adr/0006-transactional-email.md). Every other account-creation path
 * (staff, onboarding's first teammate, a new Organization's first Admin)
 * sends sendInvitationEmail below instead; there used to be "new-admin" and
 * "new-staff" variants here too, and they went with them.
 *
 * Throws on any failure — Resend reports API errors in the result rather
 * than throwing, so we surface those too. The caller decides what the
 * person who triggered it sees; nothing here is retried.
 */
export async function sendCredentialsEmail(input: {
  to: string;
  name: string;
  temporaryPassword: string;
  /** Omitted for a Platform Admin reset — they have no Store to name
   *  (docs/adr/0007-platform-admin-role.md); the lead sentence drops the
   *  "for X" clause entirely rather than naming one that doesn't apply. */
  organizationName?: string;
}): Promise<void> {
  const { to, name, temporaryPassword, organizationName } = input;
  const loginUrl = `${appBaseURL()}/login`;

  const { html, text } = await renderParts(
    CredentialsEmail({ to, name, temporaryPassword, organizationName, loginUrl }),
  );

  const { error } = await resend().emails.send({
    from: FROM,
    to: [to],
    subject: subject("Your SuSeeOS password has been reset"),
    text,
    html,
    attachments: [LOGO_ATTACHMENT],
  });

  if (error) {
    throw new Error(`Resend refused the message: ${error.name} — ${error.message}`);
  }
}

/**
 * Invites someone to a Store. The link carries the invitation id as its
 * token; `/invite/accept` re-checks status, expiry and the recipient's email
 * server-side (docs/adr/0006 §2). The invitee sets their own name and
 * password — nothing secret is in this email, so a forward is harmless.
 */
export async function sendInvitationEmail(input: {
  to: string;
  /** The Store they're being invited to. */
  storeName: string;
  /** "Admin" / "Support Agent" / "Supplier" — already display-cased. */
  roleLabel: string;
  /** The invitation id; becomes `?token=` on the accept link. */
  token: string;
  /** Whether `to` already has an account — they sign in with their own
   *  password rather than choosing one, and the email has to say so. */
  hasAccount: boolean;
}): Promise<void> {
  const { to, storeName, roleLabel, token, hasAccount } = input;
  const url = `${appBaseURL()}/invite/accept?token=${encodeURIComponent(token)}`;

  const { html, text } = await renderParts(
    InvitationEmail({ storeName, roleLabel, url, hasAccount, forgotPasswordUrl: `${appBaseURL()}/forgot-password` }),
  );

  const { error } = await resend().emails.send({
    from: FROM,
    to: [to],
    subject: subject(`Join ${storeName} on SuSeeOS`),
    text,
    html,
    attachments: [LOGO_ATTACHMENT],
  });

  if (error) {
    throw new Error(`Resend refused the message: ${error.name} — ${error.message}`);
  }
}

/**
 * The self-service "forgot password" link (docs/adr/0008-self-service-password-reset.md).
 * `url` is built by the caller (src/lib/auth/config.ts) from the one-time
 * token, pointing at our own /reset-password page — never better-auth's
 * own callback route, which this app doesn't mount.
 *
 * Throws on failure like the others. The caller runs this *after* the
 * response has gone out, so a failure here is logged, never shown — the
 * person asking always sees the same "check your email", account or not.
 */
export async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  url: string;
  expiresIn: string;
}): Promise<void> {
  const { to, name, url, expiresIn } = input;

  const { html, text } = await renderParts(PasswordResetEmail({ name, url, expiresIn }));

  const { error } = await resend().emails.send({
    from: FROM,
    to: [to],
    subject: subject("Reset your SuSeeOS password"),
    text,
    html,
    attachments: [LOGO_ATTACHMENT],
  });

  if (error) {
    throw new Error(`Resend refused the message: ${error.name} — ${error.message}`);
  }
}
