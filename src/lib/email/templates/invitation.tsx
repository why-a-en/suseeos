import { Button, Heading, Hr, Link, Text } from "react-email";
import { EmailLayout } from "./layout";
import { brand } from "./brand";

export interface InvitationEmailProps {
  /** The Store they're being invited to. */
  storeName: string;
  /** "Admin" / "Support Agent" / "Supplier" — already display-cased. */
  roleLabel: string;
  /** The full accept-invitation link (token already applied). */
  url: string;
  /** The address already has a SuSeeOS account (another Store): they sign
   *  in with their existing password instead of choosing one. */
  hasAccount: boolean;
  /** /forgot-password, offered only to someone who already has a password. */
  forgotPasswordUrl: string;
}

/**
 * Invites someone to a Store. Rendered by src/lib/email/send.ts —
 * see docs/adr/0006-transactional-email.md.
 */
export function InvitationEmail({
  storeName,
  roleLabel,
  url,
  hasAccount,
  forgotPasswordUrl,
}: InvitationEmailProps) {
  return (
    <EmailLayout
      preview={`You're invited to join ${storeName} on SuSeeOS`}
      kicker="Invitation"
    >
      <Heading
        as="h1"
        style={{
          margin: "0 0 12px",
          fontSize: 20,
          lineHeight: "26px",
          fontWeight: 700,
          color: brand.ink,
        }}
      >
        Join {storeName}
      </Heading>
      <Text style={{ margin: "0 0 24px", fontSize: 15, lineHeight: "22px", color: brand.body }}>
        You&rsquo;ve been invited to join <strong>{storeName}</strong> on
        SuSeeOS as <strong>{roleLabel}</strong>.
      </Text>

      <Button
        href={url}
        style={{
          display: "inline-block",
          backgroundColor: brand.ink,
          color: brand.inkInvert,
          fontSize: 15,
          fontWeight: 600,
          textDecoration: "none",
          padding: "12px 28px",
          borderRadius: 8,
        }}
      >
        Accept invitation
      </Button>

      <Hr style={{ margin: "28px 0 16px", borderColor: brand.hairline }} />

      {hasAccount ? (
        <Text style={{ margin: 0, fontSize: 13, lineHeight: "20px", color: brand.muted }}>
          You already have a SuSeeOS account, so there&rsquo;s no new password
          to set — sign in with the one you already use, and you&rsquo;ll keep
          access to your other stores. Forgot it?{" "}
          <Link href={forgotPasswordUrl} style={{ color: brand.ink, textDecoration: "underline" }}>
            Reset your password
          </Link>
          . This invitation expires in 7 days.
        </Text>
      ) : (
        <Text style={{ margin: 0, fontSize: 13, lineHeight: "20px", color: brand.muted }}>
          You&rsquo;ll choose your own name and password when you accept. This
          invitation expires in 7 days.
        </Text>
      )}
      <Text style={{ margin: "8px 0 0", fontSize: 13, lineHeight: "20px", color: brand.muted }}>
        If you weren&rsquo;t expecting this, you can safely ignore this email.
      </Text>
    </EmailLayout>
  );
}

InvitationEmail.PreviewProps = {
  storeName: "Acme Resale",
  roleLabel: "Support Agent",
  url: "https://app.suseeos.com/invite/accept?token=00000000-0000-0000-0000-000000000000",
  hasAccount: false,
  forgotPasswordUrl: "https://app.suseeos.com/forgot-password",
} satisfies InvitationEmailProps;

export default InvitationEmail;
