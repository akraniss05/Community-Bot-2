import {
  ActionRowBuilder, AuditLogEvent, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits,
  type Guild, type GuildMember, type Message,
} from "discord.js";
import { AutoModEngine, NukeDetector, RaidDetector, type AutoModRule, type NukeAction, type ModuleConfig } from "@liverylab/shared";
import { Prisma } from "@liverylab/database";
import { safeRoles, hierarchyOk, type Bot } from "../core/bot";
import { guildLog } from "../core/guildlog";
import { log } from "../core/logger";
import { applyAction } from "./moderation";

export const automod = new AutoModEngine();
export const raid = new RaidDetector();
const nuke = new NukeDetector();

async function securityEvent(bot: Bot, guild: Guild, type: string, userId: string | null, details: Record<string, unknown>) {
  bot.stats.inc(guild.id, "securityEvents");
  await bot.db.securityEvent.create({ data: { guildId: guild.id, type, userId, details: details as Prisma.InputJsonValue } }).catch(() => undefined);
}

async function alert(bot: Bot, guild: Guild, channelId: string | null, roles: string[], title: string, text: string) {
  const e = await bot.embed(guild.id, { title, description: text, color: "#EF4444" });
  e.setTimestamp();
  await bot.send(guild, channelId, { content: roles.length ? roles.map((r) => `<@&${r}>`).join(" ") : undefined, embeds: [e], allowedMentions: { roles } });
  await guildLog(bot, guild, "security", { title, description: text });
}

/** Quarantäne: alle Rollen sichern und entfernen, Quarantäne-Rolle setzen. */
export async function quarantine(bot: Bot, member: GuildMember, roleId: string | null, reason: string) {
  if (!roleId) return false;
  const prev = member.roles.cache.filter((r) => r.id !== member.guild.id && !r.managed).map((r) => r.id);
  await bot.db.quarantine.upsert({
    where: { guildId_userId: { guildId: member.guild.id, userId: member.id } },
    create: { guildId: member.guild.id, userId: member.id, reason, previousRoles: prev },
    update: { reason, previousRoles: prev, releasedAt: null, releasedBy: null, createdAt: new Date() },
  });
  await safeRoles(member, [roleId], prev, `Quarantäne: ${reason}`);
  return true;
}

export async function releaseQuarantine(bot: Bot, guild: Guild, userId: string, by: string) {
  const q = await bot.db.quarantine.findUnique({ where: { guildId_userId: { guildId: guild.id, userId } } });
  if (!q || q.releasedAt) return false;
  const member = await guild.members.fetch(userId).catch(() => null);
  const qRoles = [(await bot.config.get(guild.id)).modules.get("antiraid")?.config.quarantineRole, (await bot.config.get(guild.id)).modules.get("honeypot")?.config.quarantineRole] as (string | null)[];
  if (member) await safeRoles(member, q.previousRoles, qRoles, `Freigabe durch ${by}`);
  await bot.db.quarantine.update({ where: { guildId_userId: { guildId: guild.id, userId } }, data: { releasedAt: new Date(), releasedBy: by } });
  return true;
}

// ---------- AutoMod ----------
async function runAutoMod(bot: Bot, msg: Message<true>, cfg: ModuleConfig) {
  const member = msg.member;
  if (!member || member.permissions.has(PermissionFlagsBits.Administrator)) return;
  const hits = automod.check(cfg, {
    guildId: msg.guildId, channelId: msg.channelId, authorId: msg.author.id, roleIds: [...member.roles.cache.keys()],
    content: msg.content, mentionCount: msg.mentions.users.size + msg.mentions.roles.size, mentionsEveryone: msg.mentions.everyone,
    attachmentNames: msg.attachments.map((a) => a.name), isWebhook: !!msg.webhookId, timestamp: msg.createdTimestamp,
  });
  if (!hits.length) return;
  const hit = hits[0]!;
  const rule = hit.rule as AutoModRule;
  const test = cfg.testMode as boolean;
  const actions = new Set(rule.actions);
  const done: string[] = [];
  if (!test) {
    if (actions.has("delete") && msg.deletable) { await msg.delete().catch(() => undefined); done.push("gelöscht"); }
    if (actions.has("timeout") && member.moderatable && hierarchyOk(msg.guild.members.me!, member)) {
      await applyAction(bot, { guild: msg.guild, moderatorId: bot.client.user!.id, user: msg.author, member, type: "timeout", reason: `AutoMod: ${rule.name} (${hit.reason})`, durationSec: rule.timeoutMinutes * 60, automatic: true });
      done.push("Timeout");
    } else if (actions.has("warn")) {
      await applyAction(bot, { guild: msg.guild, moderatorId: bot.client.user!.id, user: msg.author, member, type: "warn", reason: `AutoMod: ${rule.name} (${hit.reason})`, automatic: true });
      done.push("verwarnt");
    }
    if (rule.message && (actions.has("warn") || actions.has("delete"))) {
      const m = await bot.send(msg.guild, msg.channelId, { content: rule.message.replace("{user}", `<@${msg.author.id}>`).slice(0, 500) });
      if (m) setTimeout(() => void m.delete().catch(() => undefined), 8000);
    }
  }
  await securityEvent(bot, msg.guild, "automod", msg.author.id, { rule: rule.name, type: rule.type, reason: hit.reason, test, done });
  if (actions.has("log") || actions.has("alert") || actions.has("review") || test) {
    const e = await bot.embed(msg.guildId, { title: `${test ? "[TEST] " : ""}AutoMod: ${rule.name}`, color: test ? "#F59E0B" : "#EF4444" });
    e.addFields(
      { name: "Nutzer", value: `<@${msg.author.id}>`, inline: true }, { name: "Kanal", value: `<#${msg.channelId}>`, inline: true },
      { name: "Erkennung", value: hit.reason, inline: true }, { name: "Aktion", value: test ? "keine (Testmodus)" : done.join(", ") || "protokolliert", inline: true },
      { name: "Inhalt", value: msg.content.slice(0, 1000) || "—" },
    );
    const components = actions.has("review") ? [new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`amr:ok:${msg.author.id}`).setLabel("In Ordnung").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`amr:warn:${msg.author.id}`).setLabel("Verwarnen").setStyle(ButtonStyle.Danger),
    )] : [];
    await bot.send(msg.guild, rule.logChannel ?? cfg.logChannel, { embeds: [e], components });
  }
}

// ---------- Anti-Nuke ----------
async function nukeCheck(bot: Bot, guild: Guild, type: AuditLogEvent, action: NukeAction, targetId?: string) {
  const cfg = await bot.mod(guild.id, "antinuke");
  if (!cfg) return;
  const me = guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ViewAuditLog)) return;
  // Verursacher zuverlässig über Audit-Log ermitteln (max. 10s alt, Ziel passend)
  const logs = await guild.fetchAuditLogs({ type, limit: 5 }).catch(() => null);
  const entry = logs?.entries.find((e) => Date.now() - e.createdTimestamp < 10_000 && (!targetId || e.targetId === targetId));
  const executorId = entry?.executorId;
  if (!executorId || executorId === bot.client.user!.id || executorId === guild.ownerId) return;
  if ((cfg.trustedUsers as string[]).includes(executorId)) return;
  const executor = await guild.members.fetch(executorId).catch(() => null);
  if (executor?.roles.cache.some((r) => (cfg.trustedRoles as string[]).includes(r.id))) return;
  const limit = cfg[action] as number;
  const r = nuke.record(guild.id, executorId, action, limit, cfg.windowSeconds);
  if (!r.triggered) return;
  let measure = "Alarm";
  if (executor && cfg.action !== "alert") {
    if (!hierarchyOk(me, executor)) measure = "Alarm (Rollenhierarchie verhindert Gegenmaßnahme)";
    else if (cfg.action === "ban" && me.permissions.has(PermissionFlagsBits.BanMembers)) {
      await guild.members.ban(executorId, { reason: `Anti-Nuke: ${r.count}x ${action}` }).then(() => (measure = "Gebannt")).catch(() => (measure = "Ban fehlgeschlagen"));
    } else {
      const dangerous = executor.roles.cache.filter((role) => !role.managed && role.id !== guild.id && role.permissions.any([
        PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageRoles,
        PermissionFlagsBits.BanMembers, PermissionFlagsBits.KickMembers, PermissionFlagsBits.ManageWebhooks,
      ])).map((role) => role.id);
      const res = await safeRoles(executor, [], dangerous, `Anti-Nuke: ${r.count}x ${action}`);
      measure = res.removed.length ? `${res.removed.length} Rollen entzogen` : "Keine entziehbaren Rollen";
    }
  }
  await securityEvent(bot, guild, "nuke", executorId, { action, count: r.count, measure });
  await alert(bot, guild, cfg.alertChannel, cfg.alertRoles, "Anti-Nuke", await bot.tr(guild.id, "nuke.alert", { user: `<@${executorId}>`, count: r.count, action, measure }));
}

export function setupSecurity(bot: Bot) {
  // AutoMod + Honeypot-Kanäle
  bot.on("messageCreate", async (msg) => {
    if (!msg.inGuild() || msg.author.id === bot.client.user?.id) return;
    const hp = await bot.mod(msg.guildId, "honeypot");
    if (hp && (hp.channels as string[]).includes(msg.channelId) && !msg.author.bot) {
      await honeypotTriggered(bot, msg.member, msg.guild, msg.channelId, hp, msg);
      return;
    }
    if (msg.author.bot && !msg.webhookId) return;
    const am = await bot.mod(msg.guildId, "automod");
    if (am) await runAutoMod(bot, msg, am);
  });

  bot.component("amr", "automod", async (i, [op, userId]) => {
    if (!i.isButton()) return;
    if (!(i.member as GuildMember).permissions.has(PermissionFlagsBits.ModerateMembers)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
    if (op === "warn") {
      const user = await bot.client.users.fetch(userId!);
      const member = await i.guild!.members.fetch(userId!).catch(() => null);
      await applyAction(bot, { guild: i.guild!, moderatorId: i.user.id, user, member, type: "warn", reason: "AutoMod-Prüfung" });
    }
    return i.update({ components: [], content: `${op === "warn" ? "⚠️ Verwarnt" : "✅ Geprüft"} von <@${i.user.id}>` });
  });

  // Anti-Raid
  bot.on("guildMemberAdd", async (member) => {
    const cfg = await bot.mod(member.guild.id, "antiraid");
    if (!cfg) return;
    const a = raid.assess(member.guild.id, cfg as never, { accountCreatedAt: member.user.createdTimestamp, username: member.user.username, displayName: member.displayName });
    if (a.raidTriggered) {
      await securityEvent(bot, member.guild, "raid", null, { joins: a.joinsInWindow });
      await alert(bot, member.guild, cfg.alertChannel, cfg.alertRoles, "Anti-Raid", await bot.tr(member.guild.id, "raid.alert", { count: a.joinsInWindow, seconds: cfg.joinWindowSeconds, minutes: cfg.autoResetMinutes }));
      if (cfg.lockdownSlowmode) {
        for (const ch of member.guild.channels.cache.filter((c) => c.type === ChannelType.GuildText).values()) {
          if (ch.type === ChannelType.GuildText && ch.rateLimitPerUser < 10) await ch.setRateLimitPerUser(10, "Anti-Raid").catch(() => undefined);
        }
      }
    }
    if (member.user.bot) return;
    const reasons: string[] = [];
    if (a.inRaidMode) reasons.push("Raid-Modus");
    if (a.youngAccount) reasons.push("junger Account");
    if (a.suspiciousName) reasons.push("verdächtiger Name");
    if (!reasons.length) return;
    const action = a.inRaidMode ? cfg.raidAction : cfg.youngAccountAction;
    const reason = `Anti-Raid: ${reasons.join(", ")}`;
    if (!a.inRaidMode) await securityEvent(bot, member.guild, a.youngAccount ? "young_account" : "suspicious_name", member.id, { reasons });
    if (action === "kick" && member.kickable) await applyAction(bot, { guild: member.guild, moderatorId: bot.client.user!.id, user: member.user, member, type: "kick", reason, automatic: true });
    else if (action === "quarantine") await quarantine(bot, member, cfg.quarantineRole, reason);
    if (!a.inRaidMode || action === "alert") await guildLog(bot, member.guild, "security", { title: "Verdächtiger Beitritt", description: `<@${member.id}> – ${reasons.join(", ")} → ${action}`, userId: member.id });
  });

  // Anti-Nuke
  bot.on("channelDelete", async (ch) => { if ("guild" in ch) await nukeCheck(bot, ch.guild, AuditLogEvent.ChannelDelete, "channelDelete", ch.id); });
  bot.on("channelCreate", async (ch) => nukeCheck(bot, ch.guild, AuditLogEvent.ChannelCreate, "channelCreate", ch.id));
  bot.on("roleDelete", async (r) => nukeCheck(bot, r.guild, AuditLogEvent.RoleDelete, "roleDelete", r.id));
  bot.on("roleUpdate", async (o, n) => { if (o.permissions.bitfield !== n.permissions.bitfield) await nukeCheck(bot, n.guild, AuditLogEvent.RoleUpdate, "roleUpdate", n.id); });
  bot.on("guildBanAdd", async (b) => nukeCheck(bot, b.guild, AuditLogEvent.MemberBanAdd, "ban", b.user.id));
  bot.on("guildMemberRemove", async (m) => nukeCheck(bot, m.guild, AuditLogEvent.MemberKick, "kick", m.id));
  bot.on("webhooksUpdate", async (ch) => nukeCheck(bot, ch.guild, AuditLogEvent.WebhookCreate, "webhookCreate"));
  bot.on("guildMemberAdd", async (m) => { if (m.user.bot) await nukeCheck(bot, m.guild, AuditLogEvent.BotAdd, "botAdd", m.id); });

  // Honeypot-Button
  bot.component("hp", "honeypot", async (i) => {
    const cfg = (await bot.mod(i.guildId!, "honeypot"))!;
    await i.deferUpdate().catch(() => undefined);
    await honeypotTriggered(bot, i.member as GuildMember, i.guild!, i.channelId, cfg);
  });
  bot.publisher("honeypot", async (guild, cfg) => {
    if (!cfg.panelChannel) throw new Error("Kein Panel-Kanal gesetzt");
    const e = await bot.embed(guild.id, { description: cfg.panelText });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("hp:trap").setLabel(cfg.buttonLabel).setStyle(ButtonStyle.Secondary));
    const m = await bot.send(guild, cfg.panelChannel, { embeds: [e], components: [row] });
    if (!m) throw new Error("Senden fehlgeschlagen (Rechte?)");
    return m.url;
  });

  bot.every(10 * 60_000, "security-cleanup", async () => { automod.cleanup(); raid.cleanup(); nuke.cleanup(); });
}

async function honeypotTriggered(bot: Bot, member: GuildMember | null, guild: Guild, channelId: string, cfg: ModuleConfig, msg?: Message) {
  if (!member || member.user.bot) return;
  if (member.permissions.has(PermissionFlagsBits.ManageMessages) || member.roles.cache.some((r) => (cfg.trustedRoles as string[]).includes(r.id))) return;
  if (msg && cfg.deleteMessage && !cfg.testMode) await msg.delete().catch(() => undefined);
  const test = cfg.testMode as boolean;
  let done = test ? "Testmodus – keine Aktion" : cfg.action;
  if (!test) {
    try {
      const reason = "Honeypot ausgelöst";
      const canAct = hierarchyOk(guild.members.me!, member);
      if (!canAct) done = "keine (Hierarchie)";
      else if (cfg.action === "quarantine") await quarantine(bot, member, cfg.quarantineRole, reason);
      else if (cfg.action === "timeout") await applyAction(bot, { guild, moderatorId: bot.client.user!.id, user: member.user, member, type: "timeout", reason, durationSec: cfg.timeoutMinutes * 60, automatic: true });
      else if (cfg.action === "kick") await applyAction(bot, { guild, moderatorId: bot.client.user!.id, user: member.user, member, type: "kick", reason, automatic: true });
      else if (cfg.action === "ban") await applyAction(bot, { guild, moderatorId: bot.client.user!.id, user: member.user, member, type: "ban", reason, automatic: true, deleteMessageSeconds: 3600 });
    } catch (e) { log.warn("Honeypot-Aktion fehlgeschlagen", e); done = "fehlgeschlagen"; }
  }
  await securityEvent(bot, guild, "honeypot", member.id, { channelId, action: done, test, content: msg?.content?.slice(0, 200) });
  const text = await bot.tr(guild.id, "honeypot.alert", { user: `<@${member.id}> (${member.user.tag})`, channel: `<#${channelId}>`, action: done });
  const e = await bot.embed(guild.id, { title: "Honeypot", description: text, color: "#EF4444" });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`qrel:${member.id}`).setLabel("Freigeben").setStyle(ButtonStyle.Success));
  await bot.send(guild, cfg.alertChannel, { embeds: [e], components: cfg.action === "quarantine" && !test ? [row] : [] });
}

export function setupQuarantineRelease(bot: Bot) {
  bot.component("qrel", null, async (i, [userId]) => {
    if (!i.isButton()) return;
    if (!(i.member as GuildMember).permissions.has(PermissionFlagsBits.ModerateMembers)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
    const ok = await releaseQuarantine(bot, i.guild!, userId!, i.user.id);
    await bot.db.securityEvent.updateMany({ where: { guildId: i.guildId!, userId, resolved: false }, data: { resolved: true, falsePositive: true } });
    return i.update({ components: [], content: ok ? `✅ Freigegeben von <@${i.user.id}>` : "Nicht in Quarantäne." });
  });
}
