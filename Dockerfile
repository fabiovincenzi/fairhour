# Production image for the Fairhour web app.
#
# Multi-stage build: dependencies and the Next.js standalone output are produced in the builder,
# and the runtime image contains only that output on a slim Node.js Alpine base.
#
# The image:
# - runs as the non-root `nextjs` user (uid 1001);
# - runs with a read-only root filesystem: /tmp is declared as a volume, so
#   `docker run --read-only <image>` works without extra flags (an operator can mount a tmpfs
#   there instead);
# - the HEALTHCHECK probes GET /api/health on the app port;
# - keeps the uncompressed image under the documented size budget of 300 MiB: the build fails if
#   the runtime filesystem grows past it, so a regression cannot ship silently.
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
# under .next/cache, so point that directory at the writable /tmp volume. The target is created at
# startup because the volume mount hides anything baked into /tmp at build time.
RUN ln -s /tmp/next-cache /app/apps/web/.next/cache

# Declare /tmp as a volume: Docker mounts a writable volume there even when the root filesystem is
# read-only, so `docker run --read-only` leaves exactly one writable path.
VOLUME ["/tmp"]

# Enforce the documented size budget on the uncompressed runtime filesystem. `du -x` stays on the
# image's own filesystem and ignores the kernel mounts; the build fails when the budget is exceeded.
ARG IMAGE_SIZE_BUDGET_MIB=300
RUN set -eu; \
    size_kib=$(du -xsk / | cut -f1); \
    budget_kib=$((IMAGE_SIZE_BUDGET_MIB * 1024)); \
    echo "Runtime filesystem size: ${size_kib} KiB (budget: ${budget_kib} KiB)"; \
    test "$size_kib" -le "$budget_kib"

USER nextjs

EXPOSE 3000

# Probe the same endpoint operators use. `node` is always present, so no extra HTTP client is
# needed in the runtime image.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || '3000') + '/api/health').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"

# /tmp is world-writable (mode 1777), so the non-root user can create the cache directory there
# even when /tmp is a fresh tmpfs. Then hand over to the Next.js standalone server.
CMD ["sh", "-c", "mkdir -p /tmp/next-cache && exec node apps/web/server.js"]
