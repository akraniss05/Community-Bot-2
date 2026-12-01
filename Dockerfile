# DBase: GitHub Pages serves the UI; this container runs API + bot + private Redis.
FROM node:22-slim
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH COREPACK_HOME=/opt/corepack
RUN corepack enable && apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates tini redis-server && rm -rf /var/lib/apt/lists/*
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
RUN pnpm db:generate && pnpm --filter @liverylab/api build && pnpm --filter @liverylab/bot build \
 && mkdir -p /app/backups \
 && chown -R node:node /app /opt/corepack /pnpm
ENV NODE_ENV=production PORT=3000 START_BOT=true BACKUP_DIR=/app/backups
ENV FRONTEND_URL=https://livery-lab.app PUBLIC_URL=https://public-api.livery-lab.app REDIS_MODE=local
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["bash","scripts/dbase-start.sh"]
