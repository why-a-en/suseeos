# Deploying on DigitalOcean (container)

The app ships as one Docker image (`Dockerfile`) and runs on
**DigitalOcean App Platform**, which builds that Dockerfile straight from
GitHub on every push. Nothing about Vercel is removed — `vercel.json` and the
`VERCEL_*` fallbacks still work — so either host can serve the same code.

| | Production | Staging |
|---|---|---|
| Spec | `.do/app.yaml` | `.do/app.staging.yaml` |
| Branch | `main` | `dev` |
| `APP_ENV` | `production` | `staging` |
| Region | `sgp` (next to Neon `ap-southeast-1`) | `sgp` |

```
push to dev/main ──► App Platform builds Dockerfile ──► health check /api/health ──► traffic switches
                 └─► GitHub Action migrate.yml runs drizzle-kit migrate against that branch's Neon DB
```

## What's in the image

- `next build` with `NEXT_OUTPUT=standalone` → `.next/standalone/server.js`
  plus only the traced `node_modules` (argon2's native binary included).
- `node:24-slim` (Debian/glibc — argon2's prebuilt binaries need glibc).
- Runs as the unprivileged `node` user on port 3000; Node is PID 1 so
  `SIGTERM` drains in-flight requests.
- No secrets are baked in. The build uses a placeholder `DATABASE_URL` only
  so `src/db/client.ts` can be imported; the pool never connects at build.

## First-time setup

1. Install and log in to `doctl`:
   `doctl auth init` (needs a DO API token).
2. Give App Platform access to the GitHub repo (DO control panel →
   Apps → Create → GitHub → authorize `why-a-en/suseeos`). Once only.
3. Create the apps:
   ```bash
   doctl apps create --spec .do/app.staging.yaml
   doctl apps create --spec .do/app.yaml
   ```
4. In each app → **Settings → web → Environment Variables**, fill in every
   `SECRET` and the empty values (`R2_BUCKET_NAME`, `R2_PUBLIC_URL`). Use the
   same values Vercel has per environment (`vercel env pull` shows them).
   `DATABASE_URL` is the **pooled `app_user`** URL for that environment's
   Neon branch — never the owner role (see `.env.example`).
5. Add the domain: uncomment `domains:` in `.do/app.yaml` (or add it in the
   panel), then point DNS at the app. `${APP_URL}` — and so
   `BETTER_AUTH_URL` / `APP_BASE_URL` — follows the primary domain
   automatically.

## Environment variables

| Variable | When | Notes |
|---|---|---|
| `APP_ENV` | build + run | `production` only on main's app. Replaces `VERCEL_ENV` for the PWA name and the email dev banner. Must be build-time: the manifest is prerendered. |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | build | **Set before scaling past 1 instance.** Without a fixed key each build/instance makes its own, and a Server Action can land on a container that can't decrypt it. |
| `DEPLOYMENT_VERSION` | build | Optional. Enables Next's version-skew protection (`deploymentId`). App Platform can't supply it for Dockerfile builds — bindable vars like `${_self.COMMIT_HASH}` are run-time only there — so it's only set when the image is built in CI (see below). |
| `BETTER_AUTH_URL`, `APP_BASE_URL` | run | `${APP_URL}` in the spec. |
| `DATABASE_URL`, `BETTER_AUTH_SECRET`, `R2_*`, `RESEND_API_KEY` | run | Same as `.env.example`. |

## Migrations

Unchanged: `.github/workflows/migrate.yml` runs `drizzle-kit migrate` on
every push to `dev`/`main`, independently of whichever host deploys. As on
Vercel, it runs alongside the deploy rather than strictly before it — keep
migrations additive (expand, then contract in a later PR) so the old and new
code both run against the migrated schema.

## Updating a spec — the secrets gotcha

`doctl apps update <id> --spec .do/app.yaml` replaces the whole spec. A
`SECRET` env var that has no value in the file you push can be **cleared**.
Safe routine:

```bash
doctl apps spec get <app-id> > /tmp/live.yaml   # has EV[...] encrypted secrets
# copy your change into /tmp/live.yaml, then:
doctl apps update <app-id> --spec /tmp/live.yaml
```

…and mirror the non-secret change back into `.do/*.yaml` in a PR.

## Run the production image locally

```bash
docker compose up --build        # http://localhost:3000, uses .env.local
```

Or by hand:

```bash
docker build -t suseeos --build-arg APP_ENV=local .
docker run --rm -p 3000:3000 --env-file .env.local suseeos
curl localhost:3000/api/health   # {"status":"ok"}
```

## What you give up vs. Vercel

- **Per-PR preview URLs.** App Platform deploys a branch, not every PR.
  Staging (`dev`) is the shared preview. Keeping the Vercel project linked
  for PR previews is an option; it costs nothing to leave on.
- **Neon branch-per-PR** came from the Vercel integration. Without it,
  staging uses `dev`'s Neon branch and PRs don't get their own DB.
- **CDN in front of static assets.** `/_next/static` is served by the Node
  server (immutable cache headers, so browsers cache well). Put Cloudflare
  in front of the domain if edge caching matters.

## Optional: build in CI and deploy an image

If you want `DEPLOYMENT_VERSION` set, or migrations to finish *before* the
new code goes live, build the image in GitHub Actions instead (pass
`--build-arg DEPLOYMENT_VERSION=${{ github.sha }}`), push it to DigitalOcean
Container Registry, and point the spec's service at `image:` instead of
`github:`/`dockerfile_path`. Not set up yet — the GitHub-build path above is
simpler and enough for one instance.
