import { getPrisma } from "@liverylab/database";
import { buildApp } from "./app";
import { MemoryBus, RedisBus, type Bus } from "./bus";
import { createDiscordApi } from "./discord";
import { loadEnv } from "./env";

const env = loadEnv();
const db = getPrisma();
const bus: Bus = env.REDIS_URL ? new RedisBus(env.REDIS_URL) : new MemoryBus();
const discord = createDiscordApi({ clientId: env.DISCORD_CLIENT_ID, clientSecret: env.DISCORD_CLIENT_SECRET, botToken: env.DISCORD_BOT_TOKEN });
const app = await buildApp({ db, bus, discord, env });

if (!env.REDIS_URL) app.log.warn("REDIS_URL fehlt: Panel-Veröffentlichung und Live-Aktionen sind deaktiviert. Bot lädt Konfiguration per Polling.");

// Aufräumen: abgelaufene Sessions
const cleanup = setInterval(() => {
  db.session.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { lt: new Date(Date.now() - 7 * 86_400_000) } }] } }).catch(() => undefined);
}, 3_600_000);

async function shutdown(sig: string) {
  app.log.info(`${sig} – fahre herunter`);
  clearInterval(cleanup);
  await app.close();
  await bus.close();
  await db.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

await app.listen({ port: env.API_PORT, host: env.API_HOST });
