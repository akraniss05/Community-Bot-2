import { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, REST, Routes, SlashCommandBuilder, type Guild, type TextChannel } from "discord.js";
import { createServer } from "node:http";
import { Redis } from "ioredis";
import { ensureGuild } from "@liverylab/database";
import { ACTION_RESULT_PREFIX, BOT_STATUS_KEY, CHANNEL_ACTIONS, CHANNEL_CONFIG, CUSTOM_COMMAND_NAME, type ActionEvent, type ConfigEvent } from "@liverylab/shared";
import { isSafeHttpsUrlSync } from "@liverylab/security";
import type { Bot } from "./bot";
import { log } from "./logger";
import { endGiveaway, renderGiveaway } from "../modules/community";
import { raid, releaseQuarantine } from "../modules/security";

/** Globale Befehle einmalig registrieren; Custom Commands pro Server. */
export async function registerCommands(bot: Bot) {
  const rest = new REST({ version: "10" }).setToken(bot.env.DISCORD_BOT_TOKEN);
  const body = [...bot.commands.values()].map((c) => c.json);
  if (bot.env.DEV_GUILD_ID) await rest.put(Routes.applicationGuildCommands(bot.env.DISCORD_CLIENT_ID, bot.env.DEV_GUILD_ID), { body });
  else await rest.put(Routes.applicationCommands(bot.env.DISCORD_CLIENT_ID), { body });
  log.info(`${body.length} Befehle registriert${bot.env.DEV_GUILD_ID ? " (Dev-Server)" : " (global)"}`);
}

const syncedCustom = new Map<string, string>();
export async function syncCustomCommands(bot: Bot, guild: Guild) {
  const cfg = await bot.mod(guild.id, "customcommands");
  const cmds = ((cfg?.commands as { name: string; description: string }[]) ?? []).filter((c) => CUSTOM_COMMAND_NAME.test(c.name) && !bot.commands.has(c.name));
  const sig = JSON.stringify(cmds.map((c) => [c.name, c.description]));
  if (syncedCustom.get(guild.id) === sig) return;
  if (bot.env.DEV_GUILD_ID === guild.id) return; // Dev-Server nutzt Gilden-Befehle für globale Befehle
  const json = cmds.map((c) => new SlashCommandBuilder().setName(c.name).setDescription((c.description || "Eigener Befehl").slice(0, 100)).setDMPermission(false).toJSON());
  await guild.commands.set(json).then(() => syncedCustom.set(guild.id, sig)).catch((e) => log.warn(`Custom Commands ${guild.id}`, e));
}

export async function syncGuild(bot: Bot, guild: Guild) {
  await ensureGuild(bot.db, { id: guild.id, name: guild.name, icon: guild.icon, ownerId: guild.ownerId, memberCount: guild.memberCount });
}

async function handleAction(bot: Bot, e: ActionEvent): Promise<{ ok: boolean; error?: string; data?: unknown }> {
  const guild = bot.client.guilds.cache.get(e.guildId);
  if (!guild) return { ok: false, error: "Bot ist nicht auf diesem Server" };
  switch (e.type) {
    case "publishPanel": {
      const pub = bot.publishers.get(e.module);
      if (!pub) return { ok: false, error: "Modul hat kein Panel" };
      bot.config.invalidate(guild.id);
      const g = await bot.config.get(guild.id);
      const m = g.modules.get(e.module);
      if (!m?.enabled) return { ok: false, error: "Modul ist deaktiviert" };
      return { ok: true, data: { url: await pub(guild, m.config, e.index) } };
    }
    case "sendEmbed": {
      const em = e.embed as { title?: string; description?: string; url?: string; color?: string; thumbnail?: string; image?: string; author?: string; footer?: string; timestamp?: boolean; fields?: { name: string; value: string; inline?: boolean }[]; buttons?: { label: string; url: string }[]; content?: string };
      const emb = await bot.embed(guild.id, { title: em.title, description: em.description, color: em.color, footer: em.footer });
      if (em.url) emb.setURL(em.url);
      if (em.thumbnail && isSafeHttpsUrlSync(em.thumbnail)) emb.setThumbnail(em.thumbnail);
      if (em.image && isSafeHttpsUrlSync(em.image)) emb.setImage(em.image);
      if (em.author) emb.setAuthor({ name: em.author });
      if (em.timestamp) emb.setTimestamp();
      if (em.fields?.length) emb.addFields(em.fields);
      const components = em.buttons?.length ? [new ActionRowBuilder<ButtonBuilder>().addComponents(em.buttons.map((b) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(b.label).setURL(b.url)))] : [];
      const msg = await bot.send(guild, e.channelId, { content: em.content || undefined, embeds: [emb], components, allowedMentions: { parse: [] } });
      return msg ? { ok: true, data: { url: msg.url } } : { ok: false, error: "Senden fehlgeschlagen (Kanal/Rechte prüfen)" };
    }
    case "createGiveaway": {
      const r = await renderGiveaway(bot, e.giveawayId);
      if (!r) return { ok: false, error: "Giveaway nicht gefunden" };
      const msg = await bot.send(guild, r.g.channelId, r.payload);
      if (!msg) return { ok: false, error: "Senden fehlgeschlagen" };
      await bot.db.giveaway.update({ where: { id: r.g.id }, data: { messageId: msg.id } });
      return { ok: true, data: { url: msg.url } };
    }
    case "endGiveaway": {
      const w = await endGiveaway(bot, e.giveawayId, e.reroll);
      return w ? { ok: true, data: { winners: w } } : { ok: false, error: "Nicht möglich" };
    }
    case "endRaid":
      raid.endRaid(guild.id);
      return { ok: true };
    case "releaseMember":
      return (await releaseQuarantine(bot, guild, e.userId, e.requestedBy)) ? { ok: true } : { ok: false, error: "Nicht in Quarantäne" };
    case "leaveGuild":
      await guild.leave();
      return { ok: true };
  }
}

export function startRedis(bot: Bot) {
  if (!bot.env.REDIS_URL) {
    bot.config.maxAgeMs = 60_000; // Polling-Fallback
    log.warn("Kein REDIS_URL: Konfiguration wird alle 60s neu geladen, Dashboard-Aktionen sind deaktiviert.");
    return null;
  }
  const sub = new Redis(bot.env.REDIS_URL, { maxRetriesPerRequest: 2, connectTimeout: 10000 });
  const pub = new Redis(bot.env.REDIS_URL, { maxRetriesPerRequest: 2, connectTimeout: 10000 });
  for (const r of [sub, pub]) r.on("error", (e) => log.warn("Redis-Verbindungsfehler: " + (e.name || "Error")));
  void sub.subscribe(CHANNEL_CONFIG, CHANNEL_ACTIONS).catch(() => log.warn("Redis-Abonnement fehlgeschlagen; Verbindung wird erneut versucht."));
  sub.on("message", (channel, raw) => {
    void (async () => {
      let e: ConfigEvent | ActionEvent;
      try { e = JSON.parse(raw); } catch { return; }
      if (channel === CHANNEL_CONFIG) {
        bot.config.invalidate(e.guildId);
        const guild = bot.client.guilds.cache.get(e.guildId);
        if (guild && e.type === "moduleUpdated" && (e as { module: string }).module === "customcommands") await syncCustomCommands(bot, guild);
        return;
      }
      const a = e as ActionEvent;
      if (!bot.client.guilds.cache.has(a.guildId)) return; // anderer Shard
      let result;
      try { result = await handleAction(bot, a); } catch (err) { result = { ok: false, error: (err as Error).message.slice(0, 200) }; }
      await pub.set(ACTION_RESULT_PREFIX + a.requestId, JSON.stringify(result), "EX", 60);
      log.info(`Aktion ${a.type} für ${a.guildId}: ${result.ok ? "ok" : result.error}`);
    })().catch((err) => log.error("Redis-Nachricht", err));
  });
  // Status-Heartbeat für Dashboard/Statusseite
  bot.every(30_000, "status-heartbeat", async () => {
    if (!bot.client.isReady()) return;
    const mem = process.memoryUsage();
    await pub.set(BOT_STATUS_KEY, JSON.stringify({
      updatedAt: Date.now(), ping: Math.round(bot.client.ws.ping), guilds: bot.client.guilds.cache.size, uptimeSec: Math.round((Date.now() - bot.startedAt) / 1000),
      rssMb: Math.round(mem.rss / 1e6), heapMb: Math.round(mem.heapUsed / 1e6), raids: bot.client.guilds.cache.filter((g) => raid.isRaid(g.id)).map((g) => g.id), cachedConfigs: bot.config.size,
    }), "EX", 120);
  });
  return { sub, pub };
}

export function startHealthServer(bot: Bot) {
  const srv = createServer((req, res) => {
    const ready = bot.client.isReady();
    res.writeHead(req.url === "/health" ? 200 : ready ? 200 : 503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: ready, ping: bot.client.ws.ping, guilds: bot.client.guilds.cache.size }));
  });
  srv.listen(bot.env.BOT_HEALTH_PORT, "0.0.0.0");
  return srv;
}

/** Prüft beim Start fehlende Bot-Rechte und protokolliert sie (Setup-Assistent zeigt sie an). */
export function missingPermissions(guild: Guild) {
  const need = { ManageRoles: PermissionFlagsBits.ManageRoles, ManageChannels: PermissionFlagsBits.ManageChannels, KickMembers: PermissionFlagsBits.KickMembers, BanMembers: PermissionFlagsBits.BanMembers, ModerateMembers: PermissionFlagsBits.ModerateMembers, ManageMessages: PermissionFlagsBits.ManageMessages, ViewAuditLog: PermissionFlagsBits.ViewAuditLog, MoveMembers: PermissionFlagsBits.MoveMembers };
  const me = guild.members.me;
  return Object.entries(need).filter(([, p]) => !me?.permissions.has(p)).map(([k]) => k);
}

export type { TextChannel };
