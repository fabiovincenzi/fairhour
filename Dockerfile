# Production image for the Fairhour web app.
#
# Multi-stage build: dependencies and the Next.js standalone output are produced in the builder,
# and the runtime image contains only that output on a slim Node.js Alpine base.
#
# Guarantees, checked by the `verify` job in .github/workflows/docker.yml:
#   - runs as the non-root `nextjs` user (uid 1001);
#   - runs with a read-only root filesystem (the Next.js cache is symlinked to /tmp, which is
#     mounted as a writable tmpfs);
#   - the HEALTHCHECK probes GET /api/health on the app port;
#   - the image content stays under the documented size budget of 250 MiB, measured with
#     `docker image inspect` (`.Size`).
#
# The Next.js standalone output is produced by `output: "standalone"` in apps/web/next.config.ts.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-alpine AS base
# Next.js and its native dependencies expect a glibc compatibility layer on Alpine.
RUN apk add --no-cache libc6-compat
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
# The lockfile is committed, so the image always installs the reviewed dependency tree.
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @fairhour/web build

FROM node:${NODE_VERSION}-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN apk add --no-cache libc6-compat \
    && addgroup --system --gid 1001 nodejs \
    && adduser --system --uid 1001 --ingroup nodejs nextjs

# Only the standalone server, its traced node_modules, the static assets and public files ship.
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public

# The image filesystem is read-only at runtime. Next.js still wants to write its image/fetch cache
# under .next/cache, so point that directory at the writable /tmp tmpfs.
RUN mkdir -p /tmp/next-cache \
    && ln -s /tmp/next-cache /app/apps/web/.next/cache \
    && chown -R nextjs:nodejs /tmp/next-cache

USER nextjs

EXPOSE 3000

# Probe the same endpoint operators use. `node` is always present, so no extra HTTP client is
# needed in the runtime image.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/api/health').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "apps/web/server.js"]
