import { Button, Heading, Hr, Text } from "react-email";
import { EmailLayout } from "./layout";
import { brand } from "./brand";

export interface PasswordResetEmailProps {
  name: string;
  /** The full /reset-password link (token already applied). */
  url: string;
  /** How long the link stays usable, already phrased — "1 hour". */
  expiresIn: string;
}

/**
 * The self-service "forgot password" link (docs/adr/0008-self-service-password-reset.md).
 * Rendered by src/lib/email/send.ts. Unlike CredentialsEmail nothing secret
 * is in here beyond the one-time link itself — the person chooses the new
 * password on our page.
 */
export function PasswordResetEmail({ name, url, expiresIn }: PasswordResetEmailProps) {
  return (
    <EmailLayout preview="Reset your SuSeeOS password" kicker="Password reset">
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
        Reset your password
      </Heading>
      <Text style={{ margin: "0 0 24px", fontSize: 15, lineHeight: "22px", color: brand.body }}>
        Hi {name}, someone asked to reset the password for your SuSeeOS account. Use the button
        below to choose a new one. It works for every store you belong to.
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
        Choose a new password
      </Button>

      <Hr style={{ margin: "28px 0 16px", borderColor: brand.hairline }} />

      <Text style={{ margin: 0, fontSize: 13, lineHeight: "20px", color: brand.muted }}>
        This link works once and expires in {expiresIn}. Resetting signs you out on every device.
      </Text>
      <Text style={{ margin: "8px 0 0", fontSize: 13, lineHeight: "20px", color: brand.muted }}>
        If you didn&rsquo;t ask for this, you can safely ignore this email — your password
        won&rsquo;t change.
      </Text>
    </EmailLayout>
  );
}

PasswordResetEmail.PreviewProps = {
  name: "Jordan Lee",
  url: "https://app.suseeos.com/reset-password?token=AbCdEfGhIjKlMnOpQrStUvWx",
  expiresIn: "1 hour",
} satisfies PasswordResetEmailProps;

export default PasswordResetEmail;
