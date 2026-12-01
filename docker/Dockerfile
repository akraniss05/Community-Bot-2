# LiveryLab Community Bot – ein Dockerfile, mehrere Ziele (api, bot, dashboard, migrate)
FROM node:22-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/bot/package.json apps/bot/
COPY apps/dashboard/package.json apps/dashboard/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
COPY packages/security/package.json packages/security/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm --filter @liverylab/database generate \
 && pnpm --filter @liverylab/api build \
 && pnpm --filter @liverylab/bot build
ARG API_INTERNAL_URL=http://api:4000
ARG NEXT_PUBLIC_DISCORD_CLIENT_ID=""
ENV API_INTERNAL_URL=$API_INTERNAL_URL NEXT_PUBLIC_DISCORD_CLIENT_ID=$NEXT_PUBLIC_DISCORD_CLIENT_ID
RUN pnpm --filter @liverylab/dashboard build

# ---- Migrationen (einmalig vor dem Start) ----
FROM build AS migrate
WORKDIR /app/packages/database
CMD ["pnpm", "migrate:deploy"]

# ---- API ----
FROM build AS api
ENV NODE_ENV=production
RUN mkdir -p /app/apps/api/backups && chown node:node /app/apps/api/backups
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/main.js"]

# ---- Bot ----
FROM build AS bot
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/bot
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:4001/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/main.js"]

# ---- Dashboard (Next.js standalone, klein) ----
FROM node:22-slim AS dashboard
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/dashboard/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/dashboard/.next/static ./apps/dashboard/.next/static
COPY --from=build --chown=node:node /app/apps/dashboard/public ./apps/dashboard/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/dashboard/server.js"]
