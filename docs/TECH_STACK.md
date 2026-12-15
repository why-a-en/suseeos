# Tech Stack & Infrastructure

**Status:** v2, what the app is built with today
**Last updated:** 2026-12-07
**Related:** [PRD.md](./PRD.md), [ARCHITECTURE_ROADMAP.md](./ARCHITECTURE_ROADMAP.md) (when this would change), [DATA_MODEL.md](./DATA_MODEL.md)

---

## 1. Summary

| Layer | Choice |
|---|---|
| Framework | **Next.js 16** (App Router, TypeScript, React 19), standalone output in a **Docker** image |
| Hosting | **DigitalOcean App Platform**, Singapore (`sgp`): `dev` → staging, `main` → production ([DEPLOY_DIGITALOCEAN.md](./DEPLOY_DIGITALOCEAN.md)) |
| Database | **Neon Postgres** in Singapore (AP Southeast). One branch each for `dev` and `main`, plus a throwaway branch per CI run (`.github/workflows/ci.yml`) |
| ORM and migrations | **Drizzle**; migrations run by GitHub Actions on every push to `dev` and `main` (`.github/workflows/migrate.yml`) |
| Business logic | Plain TypeScript in `src/services/`, with no Next.js imports (a lint rule enforces it). Server Actions are thin wrappers |
| Auth | **better-auth**, self-hosted: users, sessions, members and invitations are tables in our own Postgres ([ADR-0002](./adr/0002-multi-tenancy-mvp.md)) |
| Email | **Resend**, for invitations and password resets, written with React Email ([ADR-0006](./adr/0006-transactional-email.md)) |
| File storage | **Cloudflare R2** (S3-compatible); the browser uploads straight to it with a presigned URL |
| CDN / DNS | **Cloudflare**, in front of the app |
| Live updates | None. Pages refresh their data after each action; no push |
| UI | **Tailwind CSS 4** and the app's own component kit (`src/components/ui/`) on Radix primitives, with design tokens in `src/styles/tokens/` |
| Installable app | A PWA: home-screen icon, launch splash, install prompt on Android and steps on iOS |
| Error tracking | Not yet. Sentry is ready in an open PR (#68) |

## 2. Why this stack

### Next.js in a container on DigitalOcean
One codebase for frontend + backend (Server Actions), with git-based
deploys: App Platform builds the `Dockerfile` on every push to `dev` or
`main`. The app runs as one long-lived Node server rather than serverless
functions, so there are no per-request cold starts. Hosting is not a
lock-in risk: the deploy artifact is a plain Docker image that runs on any
container host. (The app ran on Vercel until December 2026.)

### Neon Postgres (not Supabase)
Relational data fits this domain (organizations ↔ products ↔ orders ↔
users). We initially considered Supabase for its bundled
DB+Auth+Storage+Realtime, but rejected it: those bundled services wrap
Postgres in Supabase-specific mechanics (GoTrue JWTs, PostgREST
auto-API, RLS conventions tied to its auth), which becomes a real
migration cost once this grows into a **multi-tenant platform** with
its own auth/billing/onboarding needs. Plain Postgres (Neon) has no
such wrapper — same SQL runs anywhere, and Neon lets us pick a region
close to our actual users.

### better-auth, self-hosted (not Clerk / Supabase Auth)
Auth started self-rolled and moved to **better-auth** once the app
needed invitations, several Stores per person and an operator role
([ADR-0002](./adr/0002-multi-tenancy-mvp.md),
[better-auth-migration.md](./plans/better-auth-migration.md)). It is a
library, not a service: every user, credential, session, membership and
invitation is a row in our own Postgres, under our own migrations, which
is what keeps the data portable ([ARCHITECTURE_ROADMAP.md §1](./ARCHITECTURE_ROADMAP.md)).
A managed provider such as Clerk would store identity outside our
database, and no Myanmar-registered business can count on being accepted
by one ([myanmar-compliance.md](./research/myanmar-compliance.md)).

- **Passwords:** argon2id, on `accounts` (moved there verbatim from the
  old self-rolled table, so nobody had to reset).
- **Sessions, not JWTs:** a `sessions` row per sign-in, checked through
  an httpOnly cookie, so a session can actually be revoked. The session
  also carries the active Store.
- **Plugins:** `organization` (Stores, members, invitations) and `admin`
  (the Platform Admin role). Store roles are this app's own, not the
  plugin's.
- **One module.** Everything auth-related goes through `src/lib/auth/`;
  the rest of the app never calls better-auth directly.

### Cloudflare R2 for storage, Cloudflare as CDN/DNS
S3-compatible API — an industry standard, trivially portable to AWS S3
later, never coupled to the app framework. Cloudflare also has strong
edge presence in Southeast Asia, which matters most for the
bandwidth-heavy parts of this app (product images, order screenshots) —
so we get Cloudflare's regional strength where it actually helps,
without taking on the compatibility friction of running Next.js itself
on Cloudflare Workers (Node API gaps, edge-only ORM drivers, D1's
relational limitations vs Postgres).

### Region choice — Myanmar & Thailand users
The actual latency lever is **region pinning**, not platform choice:
- Run the app in **Singapore (`sgp`)** on DigitalOcean, the closest
  available region to both Myanmar and Thailand.
- Provision Neon's Postgres instance in a **Singapore region** too, so
  app server and DB are co-located instead of each hopping
  cross-region independently.
- Static assets (`/_next/static`) are served by the same Node server with
  immutable cache headers. Cloudflare in front of the domain caches them
  at the edge, so the region only affects API/DB round-trips, which is
  exactly where it matters.

*Known caveat, unrelated to any host choice:* Myanmar's internet has had
real connectivity/reliability issues (throttling, intermittent
restrictions) independent of infrastructure provider — worth being
aware of, not something any CDN fully solves.

## 3. Explicitly rejected / deferred

| Option | Why not (for now) |
|---|---|
| **Supabase** (bundled DB+Auth+Storage+Realtime) | Great for a single-tenant MVP, but its bundled services couple app logic to Supabase-specific mechanics — expensive to unwind once this becomes a real multi-tenant platform. |
| **Full Cloudflare stack** (Workers + D1/Hyperdrive) | Cloudflare Workers' Next.js support (`@opennextjs/cloudflare`) has real rough edges (Node API gaps, edge-only ORM drivers); D1 is less mature than Postgres for relational multi-tenant data. Not worth the complexity at current traffic levels. |
| **Real-time push (Pusher/WebSockets/Supabase Realtime)** | At a few staff per Store and low order volume, data refreshed after each action is enough. Revisit only when someone actually complains about a stale queue. |
| **Clerk / managed auth** | Rejected for now in favour of better-auth (§2): it would put identity outside our database, and vendor acceptance of a Myanmar business isn't assured. |

## 4. Multi-tenancy — the decision that matters more than tool choice

The schema was built multi-tenant from day one, back when there was a
single business using it, because retrofitting this later is far more
painful than designing for it now. The tenant is the **Store**
([ADR-0005](./adr/0005-store-as-sole-tenant.md)):

- **Shared schema, `organization_id` column on every tenant-scoped
  table** (the standard, scalable SaaS pattern — Slack/Notion-style
  workspace model), rather than schema-per-tenant or
  database-per-tenant (which becomes operationally painful once there
  are more than a handful of Organizations — migrations run N times).
- **Postgres Row-Level Security (RLS) policies keyed on
  `organization_id`** as defense-in-depth on top of app-level scoping —
  a native Postgres feature (works on Neon, not Supabase-exclusive).
  This protects against the classic bug of a query missing its `WHERE
  organization_id = ...` clause and leaking one Organization's data to
  another — cheap insurance now, a real incident later if skipped.

(Called "vendor" earlier in this project — renamed to "Organization" to
stop colliding with the unrelated "Supplier" role; see
[CONTEXT.md](../CONTEXT.md). A sub-Store layer briefly existed underneath
this boundary — ADR-0004 — and was collapsed back out of it by ADR-0005:
`organization_id` is Store now, one boundary, no naming split left to
explain here.)

See [DATA_MODEL.md](./DATA_MODEL.md) for the schema this produces.

### Neon role setup: `app_user` vs. the owner role

The app **does not connect as `neondb_owner`**. Two Postgres roles exist
on the Neon project:

| Role | Used for | Created via |
|---|---|---|
| `neondb_owner` | Schema migrations only (`DATABASE_URL_UNPOOLED`) | Neon (default project owner) |
| `app_user` | All app runtime queries (`DATABASE_URL`, pooled) | **Plain SQL**, by hand |

This split exists because of a real gotcha, caught by actually testing
cross-org isolation rather than assuming the RLS SQL worked: **any
role created through Neon's console, CLI, or API is granted
`neon_superuser` membership, which includes `BYPASSRLS`** — it skips
every RLS policy unconditionally, regardless of `FORCE ROW LEVEL
SECURITY`. `neondb_owner` has it too (it's the default project role).

`app_user` was created with plain SQL instead, which Neon does *not*
upgrade to `neon_superuser`:

```sql
create role app_user with login password '...';
grant usage on schema public to app_user;
grant select, insert, update, delete on all tables in schema public to app_user;
```

If this project's database is ever recreated, or a new environment is
provisioned, **recreate `app_user` the same way — never via `neon roles
create` or the Neon console** — and re-verify with a real cross-org
test (insert two organizations' data, confirm a session scoped to one
can't see the other's), not just by checking the policy SQL ran without
error.

## 5. Cost expectation

DigitalOcean App Platform is the one fixed cost: two always-on containers
(production `apps-s-1vcpu-1gb`, staging `apps-s-1vcpu-0.5gb`), billed
monthly per instance; check current pricing in the DO panel. Neon,
Cloudflare (R2, CDN, DNS) and Resend free tiers should cover the rest
through early multi-Store growth. better-auth is a library, so auth adds
no service cost.

## 6. Mobile-first, and robust on real-world phone browsers

Hard requirement, not a nice-to-have — see
[PRD.md §8](./PRD.md#8-non-functional-requirements). Support Agents and the
Supplier use this primarily on phones, realistically mid-range Android
devices on Myanmar/Thailand mobile networks — not flagship phones on
fast wifi. That shapes concrete build decisions, not just a CSS
media-query afterthought:

- **Design mobile-first, literally.** Build each screen for the
  smallest target width (~320–375px) first with Tailwind's default
  (unprefixed) styles, then layer on `sm:`/`md:`/`lg:` overrides for
  larger viewports — never the reverse. A layout that was designed for
  desktop and then "made responsive" is exactly what this rules out.
- **Tablets are a layer on top, not a second app.** From `md:` (768px)
  the bottom tab bar becomes a nav rail, lists gain a table/cards view
  with pages, and sheets open as side drawers; below it nothing changes.
  See [ADR-0015](./adr/0015-tablet-layout.md).
- **Keep client-side JS small.** Lean on React Server Components for
  anything that doesn't need interactivity; keep client components
  (forms, the mark-purchased action, image pickers) as small, isolated
  islands. Smaller JS payload matters more on slow/variable mobile
  networks than on desktop broadband.
- **Images are the heaviest part of this app** (product photos, order
  screenshots) — use `next/image` for automatic resizing/lazy-loading,
  compress/resize on upload before it lands in R2, and serve thumbnails
  in list views rather than full-resolution originals.
- **Network resilience over hard failure.** Assume requests can be slow
  or drop mid-flight: show optimistic/loading states rather than blank
  screens, and make image uploads retry-friendly instead of failing the
  whole form on one flaky request.
- **Respect device chrome.** Any fixed-position UI (e.g. a bottom action
  bar) uses `env(safe-area-inset-*)` padding so it doesn't collide with
  iOS/Android gesture bars or the browser's own bottom nav.
- **Target browser matrix:** Chrome for Android, Safari iOS, and Samsung
  Internet — the realistic spread for this user base. Avoid
  bleeding-edge CSS/JS features without checking support across all
  three rather than just testing in one desktop browser's dev tools.
- **Test on real, mid-range devices** before calling something done —
  an emulator or a high-end iPhone hides exactly the performance
  problems this requirement exists to catch.
