# syntax=docker/dockerfile:1.7
#
# Production image: Next.js standalone output on Node 24 (Debian slim).
# See docs/DEPLOY_DIGITALOCEAN.md for how this runs on App Platform.
#
# Debian, not Alpine: argon2 (src/lib/auth/hash.ts) is a native addon whose
# prebuilt binaries target glibc. On musl it falls back to a node-gyp build,
# which needs a compiler toolchain in the image and is slower to build.

ARG NODE_VERSION=24

# ---- deps: install the full dependency tree once, cached on the lockfile ----
FROM node:${NODE_VERSION}-slim AS deps
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.24.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile

# ---- build ----
FROM node:${NODE_VERSION}-slim AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.24.0 --activate
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Build-time values. App Platform passes any env var scoped to build time in
# as a build arg of the same name, as long as it is declared here.
#  - APP_ENV: "production" on main's app, anything else on staging. The PWA
#    manifest is rendered at build time, so this has to be here, not only at
#    run time (src/lib/app-url.ts isProductionDeployment).
#  - DEPLOYMENT_VERSION: the commit SHA, for version-skew protection
#    (next.config.ts deploymentId).
#  - NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: must be identical across every
#    instance that serves the same build, or a Server Action posted to a
#    different container than the one that rendered the form fails to
#    decrypt. Required once the app runs more than one instance.
ARG APP_ENV
ARG DEPLOYMENT_VERSION
ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
ENV APP_ENV=${APP_ENV} \
    DEPLOYMENT_VERSION=${DEPLOYMENT_VERSION} \
    NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=${NEXT_SERVER_ACTIONS_ENCRYPTION_KEY} \
    NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1

# src/db/client.ts throws at import time without DATABASE_URL, and `next
# build` imports server modules while collecting page data. The Pool never
# connects during the build (every DB-backed route renders per request), so
# a placeholder scoped to this one command is enough — real credentials
# only ever exist at run time.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm build

# ---- runtime: only the traced server, static assets and public/ ----
FROM node:${NODE_VERSION}-slim AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# APP_ENV is read again at run time (email banner, base-URL helpers), so the
# value baked at build carries into the running container. A run-time env
# var of the same name still overrides it.
ARG APP_ENV
ENV APP_ENV=${APP_ENV}

COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Node is PID 1 and handles SIGTERM itself: Next drains in-flight requests
# and pending after() callbacks before exiting.
CMD ["node", "server.js"]
