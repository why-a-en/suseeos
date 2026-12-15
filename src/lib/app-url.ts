// The app's own public base URL, for links we put in outbound email.
//
// Same resolution order as better-auth's `resolveBaseURL` (src/lib/auth/config.ts),
// duplicated here rather than imported because that file is off-limits to
// feature code — and this needs no `next/*` either, so email helpers stay
// framework-free. `APP_BASE_URL` wins, then `BETTER_AUTH_URL`; on
// DigitalOcean both are bound to the app's own `${APP_URL}` (.do/*.yaml), so
// staging links point back at staging and production at production.
// localhost last, for `next dev`.
export function appBaseURL(): string {
  const explicit = process.env.APP_BASE_URL || process.env.BETTER_AUTH_URL;
  return explicit ? explicit.replace(/\/+$/, "") : "http://localhost:3000";
}

/** True only on the actual Production deployment (main, per CLAUDE.md's git
 *  workflow): `APP_ENV=production`, set in .do/app.yaml. False for local
 *  dev and for staging (`dev`, APP_ENV=staging). Shared by the email
 *  templates' dev-environment banner and the PWA's per-env name. */
export function isProductionDeployment(): boolean {
  return process.env.APP_ENV === "production";
}
