#!/usr/bin/env bash
set -euo pipefail
export PUBLIC_URL="${PUBLIC_URL:-${RENDER_EXTERNAL_URL:?Set PUBLIC_URL to the HTTPS website URL}}"
export NODE_ENV=production
export API_PORT=4000
export API_HOST=127.0.0.1
export API_INTERNAL_URL=http://127.0.0.1:4000
export HOSTNAME=0.0.0.0
export PORT="${PORT:-10000}"
export BACKUP_DIR="${BACKUP_DIR:-/tmp/liverylab-backups}"
mkdir -p "$BACKUP_DIR"
for key in DISCORD_CLIENT_ID DISCORD_CLIENT_SECRET DISCORD_BOT_TOKEN OWNER_DISCORD_IDS SESSION_SECRET ENCRYPTION_KEY DATABASE_URL REDIS_URL; do
  if [[ -z "${!key:-}" ]]; then echo "Missing required environment variable: $key" >&2; exit 1; fi
done
# Apply tracked migrations before accepting requests.
corepack pnpm db:migrate
api_pid=""
web_pid=""
bot_pid=""
tunnel_pid=""
cleanup() {
  trap - TERM INT EXIT
  if [[ -n "$api_pid" ]]; then kill -TERM "$api_pid" 2>/dev/null || true; fi
  if [[ -n "$web_pid" ]]; then kill -TERM "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$bot_pid" ]]; then kill -TERM "$bot_pid" 2>/dev/null || true; fi
  if [[ -n "$tunnel_pid" ]]; then kill -TERM "$tunnel_pid" 2>/dev/null || true; fi
  wait || true
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
(cd apps/api && exec node --enable-source-maps dist/main.js) &
api_pid=$!
ready=0
for ((i=0;i<60;i++)); do
  kill -0 "$api_pid" 2>/dev/null || { echo "API exited before readiness" >&2; exit 1; }
  if node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo "API readiness timeout" >&2; exit 1; }
node apps/dashboard/.next/standalone/apps/dashboard/server.js &
web_pid=$!
# Single-container hosts can start the bot after migration. Render remains web-only.
pids=("$api_pid" "$web_pid")
if [[ "${START_BOT:-false}" == "true" ]]; then
  (cd apps/bot && exec node --enable-source-maps dist/main.js) &
  bot_pid=$!
  pids+=("$bot_pid")
fi
# Optional outbound-only named tunnel for DBase accounts without a public web port.
# The token is read from the environment, never printed or placed in argv.
if [[ -n "${TUNNEL_TOKEN:-}" ]]; then
  command -v cloudflared >/dev/null || { echo "Cloudflare connector missing" >&2; exit 1; }
  cloudflared tunnel --no-autoupdate --protocol http2 run &
  tunnel_pid=$!
  pids+=("$tunnel_pid")
fi
# If any process exits, terminate the others and let the host restart the container.
wait -n "${pids[@]}"
exit 1
