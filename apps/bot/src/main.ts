import { ActivityType, Client, GatewayIntentBits, Options, Partials } from "discord.js";
import { getPrisma } from "@liverylab/database";
import { BRAND_NAME } from "@liverylab/shared";
import { Bot } from "./core/bot";
import { log } from "./core/logger";
import { missingPermissions, registerCommands, startHealthServer, startRedis, syncCustomCommands, syncGuild } from "./core/runtime";
import { loadBotEnv } from "./env";
import { setupModeration } from "./modules/moderation";
import { setupUtility } from "./modules/utility";
import { setupQuarantineRelease, setupSecurity } from "./modules/security";
import { setupVerification } from "./modules/verification";
import { setupWelcome } from "./modules/welcome";
import { setupLogging } from "./modules/logging";
import { setupTempVoice } from "./modules/tempvoice";
import { setupTickets } from "./modules/tickets";
import { setupApplications, setupGiveaways, setupLeveling, setupMisc, setupRoleMenus, setupSuggestions, setupTeamLists } from "./modules/community";

const env = loadBotEnv();
const db = getPrisma();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildModeration, GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.GuildWebhooks, GatewayIntentBits.GuildExpressions, GatewayIntentBits.DirectMessages,
  ],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.GuildMember, Partials.User],
  // Speicherschonender Cache
  makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, MessageManager: 200, ReactionManager: 50, PresenceManager: 0, GuildStickerManager: 0 }),
  sweepers: { ...Options.DefaultSweeperSettings, messages: { interval: 3600, lifetime: 1800 } },
  allowedMentions: { parse: ["users"], repliedUser: false },
});

const bot = new Bot(client, db, env);
setupModeration(bot);
setupUtility(bot);
setupSecurity(bot);
setupQuarantineRelease(bot);
setupVerification(bot);
setupWelcome(bot);
setupLogging(bot);
setupTempVoice(bot);
setupTickets(bot);
setupRoleMenus(bot);
setupLeveling(bot);
setupGiveaways(bot);
setupSuggestions(bot);
setupApplications(bot);
setupTeamLists(bot);
setupMisc(bot);

client.once("clientReady", async (c) => {
  log.info(`Angemeldet als ${c.user.tag} auf ${c.guilds.cache.size} Servern`);
  c.user.setActivity({ name: BRAND_NAME, type: ActivityType.Watching });
  await registerCommands(bot).catch((e) => log.error("Befehlsregistrierung", e));
  for (const g of c.guilds.cache.values()) {
    await syncGuild(bot, g).catch((e) => log.warn(`Sync ${g.id}`, e));
    await syncCustomCommands(bot, g);
    const miss = missingPermissions(g);
    if (miss.length) log.warn(`Server ${g.id}: fehlende Rechte ${miss.join(", ")}`);
  }
  // Server, aus denen der Bot während Downtime entfernt wurde
  const ids = [...c.guilds.cache.keys()];
  await db.guild.updateMany({ where: { id: { notIn: ids }, botPresent: true }, data: { botPresent: false, leftAt: new Date() } });
});

bot.on("guildCreate", async (g) => { await syncGuild(bot, g); log.info(`Server beigetreten: ${g.id}`); });
bot.on("guildDelete", async (g) => { await db.guild.updateMany({ where: { id: g.id }, data: { botPresent: false, leftAt: new Date() } }); bot.config.invalidate(g.id); });
bot.on("guildUpdate", async (_o, g) => syncGuild(bot, g));

bot.every(60_000, "stats-flush", () => bot.stats.flush());
bot.every(30 * 60_000, "guild-sync", async () => { for (const g of client.guilds.cache.values()) await syncGuild(bot, g); });

client.on("error", (e) => log.error("Discord-Client", e));
client.on("shardDisconnect", (_e, id) => log.warn(`Shard ${id} getrennt – discord.js verbindet automatisch neu`));
process.on("unhandledRejection", (e) => log.error("Unbehandelte Promise-Ablehnung", e));

const redis = startRedis(bot);
const health = startHealthServer(bot);

async function shutdown(sig: string) {
  log.info(`${sig} – fahre herunter`);
  bot.stop();
  await bot.stats.flush().catch(() => undefined);
  health.close();
  redis?.sub.disconnect(); redis?.pub.disconnect();
  await client.destroy();
  await db.$disconnect();
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

await client.login(env.DISCORD_BOT_TOKEN);
