---
status: accepted
supersedes: ADR-0003 §3 (recovery is an Admin reset, not self-service)
amends: ADR-0007 (operators can recover themselves too)
---

# Self-service password reset by email

ADR-0003 refused a public "forgot password" and made recovery an Admin's
job. Its reasoning was sound for the system it described, and it said
exactly what would change it:

> What normally makes a reset safe is that it travels through a channel only
> the owner controls. Without an email provider, no such channel exists.

ADR-0006 added that channel. Since then the app already treats control of
an inbox as proof of identity, in two places:

- **The Admin reset itself** emails the temporary password to the account's
  own address and never shows it to the Admin. Whoever reads that inbox gets
  in; the Admin's judgement only decides *whether the email is sent*.
- **Accepting an invitation** creates an account marked `emailVerified` on
  the strength of having opened the link (ADR-0005 §6).

So a self-service reset link sent to the same inbox adds no new trust
assumption. What it adds is a way out of two dead ends the Admin-only path
can't reach:

1. **An account in more than one Store** (ADR-0005). A Store's Admin can
   only reset its own members. Someone invited into a second Store who has
   forgotten the password they use in the first has to go back to the first
   Store's Admin — whom the invitation screen can't even name without
   leaking which Stores an address belongs to.
2. **An Admin with no second Admin**, and a sole Platform Admin
   (ADR-0007's fellow-operator reset assumes a fellow operator).

## Decisions

**1. `/forgot-password` sends a one-time link to the address, if it has an
account.** better-auth's `requestPasswordReset`, wired through
`src/lib/auth/config.ts`. The link points at our own `/reset-password`
page, not better-auth's callback route, which this app doesn't mount.

**2. The answer never reveals whether the address has an account.** Same
screen for every address. better-auth does dummy work on a miss to even out
timing, and the email itself is sent with `after()`, once the response has
gone out, so a slow send can't reveal that the address exists either. A
failed send is logged, never shown.

**3. Links expire after 1 hour and work once.** The token is consumed as it
is checked.

**4. At most one reset email per account per minute.** Otherwise the public
form floods any known address with our mail. A repeat inside the window
still gets the same "check your email" answer.

**5. A reset signs the account out everywhere** (`revokeSessionsOnPasswordReset`),
the same rule as ADR-0003 §5, on every Store the account belongs to. The
browser that did the reset is signed out too and lands on `/login`.

**6. A reset clears `must_change_password`.** The person chose the new
password themselves, which is the condition that flag exists to establish.

**7. The Admin reset stays.** It is still the path for someone who has lost
the inbox too, and it is unchanged: generated, one-time, emailed, forced
replacement.

## Consequences

- Any Admin of any Store an account belongs to can still trigger a reset of
  it (ADR-0003 §4), and the person is then signed out on every Store. That
  was already true; it is noted here because shared accounts make it
  visible.
- There is no IP-level rate limit. better-auth's own limiter only runs in
  its HTTP handler, which this app doesn't mount. The per-account cooldown
  bounds mail to any one inbox; volume across many addresses is bounded only
  by Vercel's platform protections. Revisit with the Vercel Firewall if it is
  ever abused.
