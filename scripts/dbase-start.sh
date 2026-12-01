#!/usr/bin/env bash
# One-container deployment. API is directly reachable on the assigned HTTP port.
set -Eeuo pipefail
export NODE_ENV=production
export API_HOST=0.0.0.0
export API_PORT="${PORT:-3000}"
export BACKUP_DIR="${BACKUP_DIR:-/app/backups}"
export PUBLIC_URL="${PUBLIC_URL:-https://public-api.livery-lab.app}"
export FRONTEND_URL="${FRONTEND_URL:-https://livery-lab.app}"
mkdir -p "$BACKUP_DIR"
api_pid="" bot_pid="" redis_pid="" sleep_pid=""
cleanup() {
  trap - TERM INT EXIT
  for pid in "$bot_pid" "$api_pid" "$redis_pid" "$sleep_pid"; do
    [[ -z "$pid" ]] || kill -TERM "$pid" 2>/dev/null || true
  done
  wait || true
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
for key in DISCORD_CLIENT_ID DISCORD_CLIENT_SECRET DISCORD_BOT_TOKEN OWNER_DISCORD_IDS SESSION_SECRET ENCRYPTION_KEY DATABASE_URL; do
  if [[ -z "${!key:-}" ]]; then echo "[CONFIG] Missing required variable: $key" >&2; exit 1; fi
done
# No secrets printed; refuse invalid configuration before starting services.
node --input-type=module <<'JS'
const e = process.env;
function check(name, valid) {
  if (!valid) { console.error("[CONFIG] Invalid " + name); process.exit(1); }
}
check("DISCORD_CLIENT_ID", /^\d{17,20}$/.test(e.DISCORD_CLIENT_ID));
check("OWNER_DISCORD_IDS", e.OWNER_DISCORD_IDS.split(",").every(x => /^\d{17,20}$/.test(x.trim())));
check("SESSION_SECRET", e.SESSION_SECRET.length >= 32);
check("ENCRYPTION_KEY", /^[0-9a-f]{64}$/i.test(e.ENCRYPTION_KEY) || Buffer.from(e.ENCRYPTION_KEY, "base64").length === 32);
if (e.SUPPORT_GUILD_ID) check("SUPPORT_GUILD_ID", /^\d{17,20}$/.test(e.SUPPORT_GUILD_ID));
for (const name of ["PUBLIC_URL","FRONTEND_URL","DATABASE_URL"]) {
  let valid = false;
  try {
    const u = new URL(e[name]);
    valid = name === "DATABASE_URL" ? ["postgres:","postgresql:"].includes(u.protocol) && !!u.hostname : u.protocol === "https:" && u.origin === e[name];
  } catch {}
  check(name, valid);
}
JS
echo "[START] Checking PostgreSQL migrations"
if ! timeout 180s corepack pnpm db:migrate; then
  echo "[DATABASE] Migration failed or timed out; inspect the Prisma error above." >&2
  exit 1
fi
echo "[DATABASE] Migrations complete"
case "${REDIS_MODE:-local}" in
  local)
    # Ephemeral private message bus only; durable application data stays in PostgreSQL.
    export REDIS_URL=redis://127.0.0.1:6379
    redis-server --bind 127.0.0.1 --protected-mode yes --port 6379 --save "" --appendonly no --dir /tmp &
    redis_pid=$!
    for ((i=0;i<30;i++)); do
      if redis-cli -h 127.0.0.1 ping 2>/dev/null | grep -qx PONG; then break; fi
      sleep 1
    done
    redis-cli -h 127.0.0.1 ping | grep -qx PONG || { echo "[REDIS] Local Redis failed"; exit 1; }
    echo "[REDIS] Local private Redis ready"
    ;;
  external)
    node --input-type=module -e 'try {const u=new URL(process.env.REDIS_URL); if(!["redis:","rediss:"].includes(u.protocol)||!u.hostname||/\s/.test(process.env.REDIS_URL))throw Error();} catch {console.error("[CONFIG] Invalid REDIS_URL (URL only, no redis-cli command)");process.exit(1)}'
    echo "[REDIS] Using explicitly configured external Redis"
    ;;
  *) echo "[CONFIG] REDIS_MODE must be local or external"; exit 1 ;;
esac
(cd apps/api && exec node --enable-source-maps dist/main.js) &
api_pid=$!
ready=0
for ((i=0;i<60;i++)); do
  kill -0 "$api_pid" 2>/dev/null || { echo "[API] Process exited before readiness" >&2; exit 1; }
  if node -e 'fetch("http://127.0.0.1:"+process.env.API_PORT+"/health",{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))'; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo "[API] Readiness timeout"; exit 1; }
echo "[API] Ready on port $API_PORT (0.0.0.0)"
# A Discord login error must never take down the API or cause an instant container restart.
if [[ "${START_BOT:-true}" == "true" ]]; then
  while kill -0 "$api_pid" 2>/dev/null; do
    echo "[BOT] Starting Discord process"
    (cd apps/bot && exec node --enable-source-maps dist/main.js) &
    bot_pid=$!
    # Monitor both children; stop the container if the API or local Redis dies.
    while kill -0 "$bot_pid" 2>/dev/null; do
      kill -0 "$api_pid" 2>/dev/null || { echo "[API] Process stopped"; exit 1; }
      if [[ -n "$redis_pid" ]]; then kill -0 "$redis_pid" 2>/dev/null || { echo "[REDIS] Process stopped"; exit 1; }; fi
      sleep 2
    done
    rc=0
    wait "$bot_pid" || rc=$?
    bot_pid=""
    echo "[BOT] Exited ($rc); API stays online; retry in 60 seconds"
    sleep 60 &
    sleep_pid=$!
    wait "$sleep_pid"
    sleep_pid=""
  done
  exit 1
else
  echo "[BOT] Disabled by START_BOT=false"
  pids=("$api_pid")
  if [[ -n "$redis_pid" ]]; then pids+=("$redis_pid"); fi
  wait -n "${pids[@]}" || true
  exit 1
fi
