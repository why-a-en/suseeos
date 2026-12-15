## Git workflow

**Two long-lived branches**, no version tags — this is a continuously-deployed
app, not a versioned release:

- **`dev`** — the default branch and integration target. Deploys to the
  **staging** environment. Every feature branch opens its PR here.
- **`main`** — production. Only ever updated by a **`dev` → `main` PR**
  ("release"). The production DigitalOcean app deploys from `main`
  (`.do/app.yaml`), so a merge here is a production deploy.

Both run as a Docker container on DigitalOcean App Platform: `dev` →
`.do/app.staging.yaml`, `main` → `.do/app.yaml`. See
`docs/DEPLOY_DIGITALOCEAN.md`. There is no Vercel deployment.

Rules:

- Work happens on short-lived branches off `dev`, prefixed by type:
  `feat/…`, `fix/…`, `docs/…`, `chore/…` (e.g. `feat/order-status`,
  `fix/image-upload`, `docs/orders-feature-doc`).
  - `docs/…` is for changes that are **only** docs: a new feature doc, an
    ADR written ahead of the code, a doc brought back in line with what
    the app does. It merges like any other branch, into `dev`.
  - A doc change that goes with a code change stays on that code's
    branch: a `feat/…` that changes what a feature does updates its
    feature doc in the same PR (`docs/README.md`), not in a separate
    `docs/…` follow-up.
  - `chore/…` is tooling, dependencies, CI and config, not docs.
- Open a PR **into `dev`**; CI typechecks, lints, tests and builds the
  Docker image. There are no per-PR preview URLs: review the diff, run it
  locally if it needs eyes (`pnpm dev`, or `docker compose up --build` for
  the production image), merge, then check it on staging. Don't push
  directly to `dev` or `main`.
- **Release:** open a PR from `dev` to `main` when staging is good. Keep it
  a plain merge (no squash) so `main`'s history stays a subset of `dev`'s.
- **Hotfix:** branch off `main`, PR back into `main`, then immediately
  merge `main` back down into `dev` (or cherry-pick) so the two don't
  diverge.
- Merged PR branches auto-delete (repo setting); a weekly Action
  (`.github/workflows/stale-branches.yml`) also removes any branch with no
  commit in 30 days. Neither touches `dev`, `main`, `prototype/*`, or a
  branch with an open PR — `prototype/*` branches are kept deliberately
  (see the note on Claude Code worktrees below).
- CI creates a throwaway Neon database branch per PR run (`db-tests` in
  `.github/workflows/ci.yml`), so schema migrations in a PR run against an
  isolated DB branch, never against production data. Until its Neon secrets
  are set, that job skips its tests: a migration first runs on `dev`.
  `migrate.yml` applies migrations to `dev`'s or `main`'s database on push.

## Design approval

For any change to how a screen looks, is laid out, or what it shows:

1. **Mock it up in an artifact first**, covering every role that sees it.
2. **After each round of feedback, update the artifact** and show it again.
   Feedback is not approval: "only for admin" or "remove that section"
   means revise the mockup, not start building.
3. **Wait for the user to explicitly approve the updated mockup.** Until
   then, no app code and no PR.

## UI conventions

This is a **phone app first** (375px design width, `--content-max` 520px).
It should feel like an app you installed, not a page you loaded. The one
exception is the operator console (`/platform`), which keeps its phone
screens below `md` and has a web layout from there up (sidebar, tables, a
right-hand panel via `SideSheet`): the pieces are in
`src/app/platform/_components/web.tsx`. The design
system itself — tokens, density rules, the monochrome palette — lives in
`src/styles/tokens/*.css`; the component kit that implements it is
`src/components/ui/`. Tablets (`md:`, 768px up) get a nav rail, wide lists
with table/cards views and side drawers, layered on top of the phone styles
(`docs/adr/0015-tablet-layout.md`): a list screen uses `<Screen wide>` and
`DataViews`; forms and detail screens keep the readable column by default.
Two rules are easy to break and are checked in review:

### Every nested screen has a back button

If a screen is not one of the role's tab-bar destinations, it **must** offer
a way back in its `TopBar`. There is no browser chrome to fall back on.

- `<TopBar brand …>` — a top-level tab destination; leads with the mark.
- `<TopBar backHref="/orders" …>` — a pushed screen; leads with a back
  arrow. Use this for anything reached by tapping into something: record
  detail pages, forms, and the Home-shortcut screens (`/customers`,
  `/products`, `/parcels`, `/unsourced`), which are not tabs.
- `<TopBar onBack={…} …>` — same, when back means "step within this screen"
  (a wizard step, closing a sub-picker) rather than a route change.

`brand` and back are mutually exclusive by design. Back must always resolve
to *something*: a conditional `onBack` that can be `undefined` strands the
screen — pair it with a `backHref` fallback rather than dropping the button.

### Every press is felt

The system is monochrome, so press cannot be signalled with colour — it is
signalled with **movement and fill**, and it must fire on touch, not only on
hover. Rules:

- Never rely on `hover:` alone for press feedback. A touch produces no
  hover, so state the `active:` variant explicitly.
- Buttons and compact controls scale down: `active:scale-[0.985]` for
  full-size buttons, `active:scale-95` for icon targets, `active:scale-90`
  for the small circular ones. Full-bleed list rows highlight instead
  (`active:bg-surface-hover`) — scaling something pinned to both screen
  edges reads as a glitch.
- Transition through the motion tokens (`duration-fast`/`duration-instant`
  + `ease-standard`), never a raw ms value.
- Keep the native mobile defaults suppressed — the tap-highlight flash,
  the 300ms double-tap delay, and long-press text selection on controls are
  cleared once, globally, in `src/app/globals.css`. Don't reintroduce them
  per component.
- Reach for the kit rather than a bare `<button>`: `Button`, `IconButton`,
  `Row`, and `Toggle` already carry the correct press, focus-visible ring,
  and disabled behaviour.

## Product docs

`docs/README.md` maps every doc to the question it answers. Before
changing a feature, read its doc in `docs/features/` and the ADRs it
links; a PR that changes what a feature does updates that doc in the same
PR, and a migration updates `docs/DATA_MODEL.md`. New feature docs start
from `docs/features/_template.md`. Docs listed in `docs/pages.json` also
have a published page: rebuild and republish it when the doc changes
(`docs/README.md` § Readable pages).

## Agent skills

### Issue tracker

Issues live as GitHub issues; skills use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five canonical triage labels as-is (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
