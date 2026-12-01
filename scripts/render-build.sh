#!/usr/bin/env bash
set -euo pipefail
export NEXT_TELEMETRY_DISABLED=1
export API_INTERNAL_URL=http://127.0.0.1:4000
export NEXT_PUBLIC_DISCORD_CLIENT_ID="${DISCORD_CLIENT_ID:?Set DISCORD_CLIENT_ID in Render Environment}"
corepack pnpm install --frozen-lockfile --prod=false
corepack pnpm db:generate
corepack pnpm --filter @liverylab/api build
corepack pnpm --filter @liverylab/dashboard build
# The monorepo's standalone Next.js server needs the public and static assets alongside it.
test -f apps/dashboard/.next/standalone/apps/dashboard/server.js
mkdir -p apps/dashboard/.next/standalone/apps/dashboard/.next
cp -a apps/dashboard/.next/static apps/dashboard/.next/standalone/apps/dashboard/.next/
cp -a apps/dashboard/public apps/dashboard/.next/standalone/apps/dashboard/
