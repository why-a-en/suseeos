/**
 * Liveness probe for the container platform (DigitalOcean App Platform's
 * health check, the Dockerfile's HEALTHCHECK — docs/DEPLOY_DIGITALOCEAN.md).
 *
 * Deliberately does not touch Postgres: Neon's dev compute autosuspends on
 * idle (see .github/workflows/migrate.yml), and a probe that waits on it
 * waking would get a healthy container killed and restarted for nothing.
 * "The Node server answers" is the question; the DB has its own status.
 *
 * Public in src/proxy.ts — the probe carries no session cookie.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { status: "ok" },
    { headers: { "cache-control": "no-store" } },
  );
}
