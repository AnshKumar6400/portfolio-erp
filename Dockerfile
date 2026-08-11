# ── Stage 1: install dependencies ────────────────────────────────────────────
FROM node:22-alpine AS deps

RUN corepack enable && corepack prepare pnpm@10.17.1 --activate

WORKDIR /app 

# Copy workspace manifests for layer caching
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/web/package.json                ./apps/web/
COPY packages/company-config/package.json ./packages/company-config/
COPY packages/gst/package.json            ./packages/gst/
COPY packages/ui/package.json             ./packages/ui/

RUN pnpm install --frozen-lockfile

# ── Stage 2: build ────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

RUN corepack enable && corepack prepare pnpm@10.17.1 --activate

WORKDIR /app

COPY --from=deps /app/node_modules          ./node_modules
COPY --from=deps /app/apps/web/node_modules ./apps/web/node_modules
# Copy package-level node_modules (needed because shamefully-hoist=false)
COPY --from=deps /app/packages              ./packages
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
# Placeholder env satisfies Next.js build-time validation; real values are runtime
ENV DATABASE_URL=postgresql://x:x@x:5432/x
ENV AUTH_SECRET=build_secret_placeholder_must_be_32_chars_xx
ENV AUTH_URL=http://localhost:3001
ENV AUTH_TRUST_HOST=true

RUN pnpm --filter @rapidcircuitry/web build

# ── Stage 3: runner ───────────────────────────────────────────────────────────
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs && \
    adduser  --system --uid 1001 nextjs

# Standalone server (outputFileTracingRoot=monorepo-root means full path is preserved)
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
# Static files and public assets must sit under apps/web/ to match standalone paths
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static    ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public          ./apps/web/public

# Company config
COPY --chown=nextjs:nodejs config ./config

USER nextjs

EXPOSE 3001
ENV PORT=3001
ENV HOSTNAME=0.0.0.0

CMD ["node", "apps/web/server.js"]
