# DBase single-container deployment: original dashboard + API + Discord bot.
# No production credentials are needed during the image build.
FROM cloudflare/cloudflared:2026.11.2 AS tunnel
FROM node:22-slim
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH COREPACK_HOME=/opt/corepack NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini && rm -rf /var/lib/apt/lists/*
COPY --from=tunnel /usr/local/bin/cloudflared /usr/local/bin/cloudflared
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/bot/package.json apps/bot/
COPY apps/dashboard/package.json apps/dashboard/
COPY packages/database/package.json packages/database/
COPY packages/shared/package.json packages/shared/
COPY packages/security/package.json packages/security/
RUN pnpm install --frozen-lockfile
COPY . .
ENV API_INTERNAL_URL=http://127.0.0.1:4000
RUN pnpm db:generate && pnpm --filter @liverylab/api build && pnpm --filter @liverylab/bot build && pnpm --filter @liverylab/dashboard build \
 && mkdir -p apps/dashboard/.next/standalone/apps/dashboard/.next \
 && cp -a apps/dashboard/.next/static apps/dashboard/.next/standalone/apps/dashboard/.next/ \
 && cp -a apps/dashboard/public apps/dashboard/.next/standalone/apps/dashboard/ \
 && mkdir -p /app/backups \
 && chown -R node:node /app /opt/corepack /pnpm
ENV NODE_ENV=production PORT=3000 START_BOT=true BACKUP_DIR=/app/backups
ENV FRONTEND_URL=https://livery-lab.app PUBLIC_URL=https://public-api.livery-lab.app
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["bash","scripts/render-start.sh"]
