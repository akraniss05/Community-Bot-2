import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ModalBuilder, PermissionFlagsBits, SlashCommandBuilder,
  TextInputBuilder, TextInputStyle, type ChatInputCommandInteraction, type Guild, type GuildMember, type GuildTextBasedChannel, type User,
} from "discord.js";
import { nextCounter } from "@liverylab/database";
import { escalationFor, formatDuration, parseDuration, type EscalationStep } from "@liverylab/shared";
import { hasModAccess, hierarchyOk, type Bot } from "../core/bot";
import { guildLog } from "../core/guildlog";

export type CaseType = "warn" | "timeout" | "kick" | "ban" | "softban" | "unban" | "untimeout" | "unwarn";
const LABEL: Record<CaseType, string> = { warn: "Verwarnung", timeout: "Timeout", kick: "Kick", ban: "Ban", softban: "Softban", unban: "Unban", untimeout: "Timeout aufgehoben", unwarn: "Verwarnung entfernt" };
const MAX_TIMEOUT = 28 * 86400;

export interface ActionInput {
  guild: Guild; moderatorId: string; user: User; member: GuildMember | null; type: CaseType;
  reason: string | null; durationSec?: number | null; automatic?: boolean; deleteMessageSeconds?: number;
}

/** Führt Moderationsaktion aus, legt Fall an, DM, Log, Eskalation. */
export async function applyAction(bot: Bot, a: ActionInput): Promise<{ caseNumber: number; escalated?: string }> {
  const cfg = (await bot.mod(a.guild.id, "moderation")) ?? { dmOnAction: true, appealChannel: null, logChannel: null, escalationEnabled: false, escalation: [], warnExpiryDays: 0 };
  const reason = a.reason || (await bot.tr(a.guild.id, "mod.noReason"));
  const caseNumber = await nextCounter(bot.db, a.guild.id, "case");
  const expiresAt = a.durationSec ? new Date(Date.now() + a.durationSec * 1000) : null;
  const c = await bot.db.modCase.create({
    data: { guildId: a.guild.id, caseNumber, type: a.type, userId: a.user.id, userTag: a.user.tag, moderatorId: a.moderatorId, reason, durationSeconds: a.durationSec ?? null, expiresAt, automatic: !!a.automatic, active: !["unban", "untimeout", "unwarn"].includes(a.type) },
  });
  bot.stats.inc(a.guild.id, "cases");

  // DM vor Kick/Ban senden, sonst nicht zustellbar
  if (cfg.dmOnAction && ["warn", "timeout", "kick", "ban", "softban"].includes(a.type)) {
    const loc = await bot.locale(a.guild.id);
    const dur = a.durationSec ? `\n${loc === "de" ? "Dauer" : "Duration"}: ${formatDuration(a.durationSec, loc)}` : "";
    let text = await bot.tr(a.guild.id, "mod.dm", { server: a.guild.name, action: LABEL[a.type], reason, duration: dur });
    const components = [];
    if (cfg.appealChannel && ["ban", "timeout", "warn", "kick"].includes(a.type)) {
      text += await bot.tr(a.guild.id, "mod.dmAppeal");
      components.push(new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`appeal:${a.guild.id}:${c.id}`).setLabel(await bot.tr(a.guild.id, "appeal.button")).setStyle(ButtonStyle.Secondary)));
    }
    await a.user.send({ embeds: [await bot.embed(a.guild.id, { title: a.guild.name, description: text, color: "#F59E0B" })], components }).catch(() => undefined);
  }

  const audit = `${reason} | Fall #${caseNumber} | Mod ${a.moderatorId}`.slice(0, 512);
  switch (a.type) {
    case "timeout": await a.member?.timeout(Math.min(a.durationSec ?? 600, MAX_TIMEOUT) * 1000, audit); break;
    case "untimeout": await a.member?.timeout(null, audit); break;
    case "kick": await a.member?.kick(audit); break;
    case "ban": await a.guild.members.ban(a.user.id, { reason: audit, deleteMessageSeconds: a.deleteMessageSeconds ?? 0 }); break;
    case "softban":
      await a.guild.members.ban(a.user.id, { reason: audit, deleteMessageSeconds: a.deleteMessageSeconds ?? 86400 });
      await a.guild.members.unban(a.user.id, "Softban").catch(() => undefined);
      break;
    case "unban": await a.guild.members.unban(a.user.id, audit); break;
    default: break;
  }

  await guildLog(bot, a.guild, "moderation", {
    title: `${LABEL[a.type]} • Fall #${caseNumber}`, userId: a.user.id, overrideChannel: cfg.logChannel as string | null,
    fields: [
      { name: "Mitglied", value: `<@${a.user.id}> (${a.user.tag})`, inline: true },
      { name: "Moderator", value: a.automatic ? "Automatisch" : `<@${a.moderatorId}>`, inline: true },
      ...(a.durationSec ? [{ name: "Dauer", value: formatDuration(a.durationSec), inline: true }] : []),
      { name: "Grund", value: reason },
    ],
    thumbnail: a.user.displayAvatarURL(),
  });

  // Eskalation bei Verwarnung
  let escalated: string | undefined;
  if (a.type === "warn" && cfg.escalationEnabled) {
    const since = (cfg.warnExpiryDays as number) > 0 ? new Date(Date.now() - (cfg.warnExpiryDays as number) * 86_400_000) : new Date(0);
    const count = await bot.db.modCase.count({ where: { guildId: a.guild.id, userId: a.user.id, type: "warn", active: true, createdAt: { gte: since } } });
    const step = escalationFor(cfg.escalation as EscalationStep[], count);
    if (step) escalated = await runEscalation(bot, a, step, count, cfg.logChannel as string | null);
  }
  return { caseNumber, escalated };
}

async function runEscalation(bot: Bot, a: ActionInput, step: EscalationStep, count: number, logChannel: string | null) {
  const me = bot.client.user!.id;
  const reason = `Eskalation: ${count} Verwarnungen`;
  if (step.action === "review") {
    const text = await bot.tr(a.guild.id, "mod.review", { target: a.user.tag, count });
    await bot.send(a.guild, logChannel, { embeds: [await bot.embed(a.guild.id, { title: "Prüfung erforderlich", description: text, color: "#F59E0B" })] });
    return "review";
  }
  if (!a.member && step.action !== "ban") return undefined;
  if (a.member && !hierarchyOk(a.guild.members.me!, a.member)) return undefined;
  const dur = step.durationMinutes > 0 ? step.durationMinutes * 60 : null;
  await applyAction(bot, { ...a, moderatorId: me, type: step.action, reason, durationSec: step.action === "kick" ? null : dur, automatic: true });
  return step.action;
}

/** Prüft Aufrufer, Ziel, Hierarchie, Schutzrollen. Antwortet bei Fehler selbst. */
async function checkTarget(bot: Bot, i: ChatInputCommandInteraction, perm: bigint, target: User, needMember: boolean) {
  const cfg = (await bot.mod(i.guildId!, "moderation"))!;
  const actor = i.member as GuildMember;
  if (!hasModAccess(actor, perm, cfg.modRoles)) { await bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error"); return null; }
  if (target.id === i.user.id) { await bot.reply(i, await bot.tr(i.guildId, "error.self"), "error"); return null; }
  const member = await i.guild!.members.fetch(target.id).catch(() => null);
  if (needMember && !member) { await bot.reply(i, await bot.tr(i.guildId, "error.notMember"), "error"); return null; }
  if (member) {
    if (member.roles.cache.some((r) => (cfg.protectedRoles as string[]).includes(r.id))) { await bot.reply(i, await bot.tr(i.guildId, "error.protected"), "error"); return null; }
    if (!hierarchyOk(actor, member)) { await bot.reply(i, await bot.tr(i.guildId, "error.hierarchy"), "error"); return null; }
  }
  const reason = i.options.getString("reason");
  if (cfg.requireReason && !reason) { await bot.reply(i, await bot.tr(i.guildId, "error.reasonRequired"), "error"); return null; }
  return { member, reason, cfg };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const reasonOpt = <T,>(b: T): T => (b as any).addStringOption((o: import("discord.js").SlashCommandStringOption) => o.setName("reason").setDescription("Grund").setMaxLength(500).setAutocomplete(true)) as T;

export function setupModeration(bot: Bot) {
  const P = PermissionFlagsBits;
  const userOpt = (b: SlashCommandBuilder) => b.addUserOption((o) => o.setName("user").setDescription("Mitglied").setRequired(true)) as unknown as SlashCommandBuilder;

  // Autocomplete für vorgefertigte Gründe
  bot.on("interactionCreate", async (i) => {
    if (!i.isAutocomplete() || !i.inGuild()) return;
    const focused = i.options.getFocused(true);
    if (focused.name !== "reason") return;
    const cfg = await bot.mod(i.guildId, "moderation");
    const list = ((cfg?.presetReasons as string[]) ?? []).filter((r) => r.toLowerCase().includes(String(focused.value).toLowerCase())).slice(0, 25);
    await i.respond(list.map((r) => ({ name: r, value: r }))).catch(() => undefined);
  });

  const simple = async (i: ChatInputCommandInteraction, type: CaseType, perm: bigint, needMember: boolean, durationSec: number | null = null) => {
    const user = i.options.getUser("user", true);
    const chk = await checkTarget(bot, i, perm, user, needMember);
    if (!chk) return;
    const me = i.guild!.members.me!;
    const needBot = type === "ban" || type === "softban" ? P.BanMembers : type === "kick" ? P.KickMembers : type === "timeout" ? P.ModerateMembers : 0n;
    if (needBot && !me.permissions.has(needBot)) return bot.reply(i, await bot.tr(i.guildId, "error.botNoPermission", { perm: type }), "error");
    if ((type === "ban" || type === "softban") && chk.cfg.confirmCritical) {
      if (!(await bot.confirm(i, await bot.tr(i.guildId, "confirm.ban", { target: user.tag, reason: chk.reason ?? "—" })))) return;
    } else await i.deferReply({ flags: 64 });
    const delDays = i.options.getInteger("delete_days") ?? 0;
    const r = await applyAction(bot, { guild: i.guild!, moderatorId: i.user.id, user, member: chk.member, type, reason: chk.reason, durationSec, deleteMessageSeconds: delDays * 86400 });
    let text = await bot.tr(i.guildId, "mod.done", { action: LABEL[type], target: user.tag, case: r.caseNumber });
    if (r.escalated) text += "\n" + (await bot.tr(i.guildId, "mod.escalated", { action: r.escalated }));
    const e = await bot.embed(i.guildId, { description: text, color: "#22C55E" });
    return i.editReply({ embeds: [e], components: [] });
  };

  bot.command(reasonOpt(userOpt(new SlashCommandBuilder().setName("warn").setDescription("Mitglied verwarnen"))).setDefaultMemberPermissions(P.ModerateMembers).setDMPermission(false).toJSON(), "moderation",
    (i) => simple(i, "warn", P.ModerateMembers, true));
  bot.command(reasonOpt(userOpt(new SlashCommandBuilder().setName("kick").setDescription("Mitglied kicken"))).setDefaultMemberPermissions(P.KickMembers).setDMPermission(false).toJSON(), "moderation",
    (i) => simple(i, "kick", P.KickMembers, true));
  bot.command(reasonOpt(userOpt(new SlashCommandBuilder().setName("ban").setDescription("Nutzer bannen"))
    .addStringOption((o) => o.setName("duration").setDescription("Dauer, z. B. 7d (leer = permanent)").setMaxLength(20))
    .addIntegerOption((o) => o.setName("delete_days").setDescription("Nachrichten der letzten X Tage löschen").setMinValue(0).setMaxValue(7))).setDefaultMemberPermissions(P.BanMembers).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const d = i.options.getString("duration");
      const sec = d ? parseDuration(d) : null;
      if (d && !sec) return bot.reply(i, await bot.tr(i.guildId, "error.invalidDuration"), "error");
      return simple(i, "ban", P.BanMembers, false, sec);
    });
  bot.command(reasonOpt(userOpt(new SlashCommandBuilder().setName("softban").setDescription("Bannen und sofort entbannen (Nachrichten löschen)"))
    .addIntegerOption((o) => o.setName("delete_days").setDescription("Tage").setMinValue(1).setMaxValue(7))).setDefaultMemberPermissions(P.BanMembers).setDMPermission(false).toJSON(), "moderation",
    (i) => simple(i, "softban", P.BanMembers, true));
  bot.command(reasonOpt(userOpt(new SlashCommandBuilder().setName("timeout").setDescription("Timeout vergeben"))
    .addStringOption((o) => o.setName("duration").setDescription("z. B. 10m, 1h, 1d (max 28d)").setRequired(true).setMaxLength(20))).setDefaultMemberPermissions(P.ModerateMembers).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const sec = parseDuration(i.options.getString("duration", true));
      if (!sec || sec > MAX_TIMEOUT) return bot.reply(i, await bot.tr(i.guildId, "error.invalidDuration"), "error");
      return simple(i, "timeout", P.ModerateMembers, true, sec);
    });
  bot.command(reasonOpt(userOpt(new SlashCommandBuilder().setName("untimeout").setDescription("Timeout aufheben"))).setDefaultMemberPermissions(P.ModerateMembers).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      await simple(i, "untimeout", P.ModerateMembers, true);
      await bot.db.modCase.updateMany({ where: { guildId: i.guildId!, userId: i.options.getUser("user", true).id, type: "timeout", active: true }, data: { active: false } });
    });
  bot.command(new SlashCommandBuilder().setName("unban").setDescription("Bann aufheben")
    .addStringOption((o) => o.setName("user_id").setDescription("Discord-ID").setRequired(true).setMaxLength(20))
    .addStringOption((o) => o.setName("reason").setDescription("Grund").setMaxLength(500)).setDefaultMemberPermissions(P.BanMembers).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const cfg = (await bot.mod(i.guildId!, "moderation"))!;
      if (!hasModAccess(i.member as GuildMember, P.BanMembers, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const id = i.options.getString("user_id", true);
      const ban = /^\d{17,20}$/.test(id) ? await i.guild!.bans.fetch(id).catch(() => null) : null;
      if (!ban) return bot.reply(i, await bot.tr(i.guildId, "error.notFound"), "error");
      await i.deferReply({ flags: 64 });
      const r = await applyAction(bot, { guild: i.guild!, moderatorId: i.user.id, user: ban.user, member: null, type: "unban", reason: i.options.getString("reason") });
      await bot.db.modCase.updateMany({ where: { guildId: i.guildId!, userId: id, type: "ban", active: true }, data: { active: false } });
      return i.editReply({ embeds: [await bot.embed(i.guildId, { description: await bot.tr(i.guildId, "mod.done", { action: "Unban", target: ban.user.tag, case: r.caseNumber }), color: "#22C55E" })] });
    });

  bot.command(new SlashCommandBuilder().setName("unwarn").setDescription("Verwarnung entfernen")
    .addIntegerOption((o) => o.setName("case").setDescription("Fallnummer").setRequired(true).setMinValue(1)).setDefaultMemberPermissions(P.ModerateMembers).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const cfg = (await bot.mod(i.guildId!, "moderation"))!;
      if (!hasModAccess(i.member as GuildMember, P.ModerateMembers, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const n = i.options.getInteger("case", true);
      const r = await bot.db.modCase.updateMany({ where: { guildId: i.guildId!, caseNumber: n, type: "warn", active: true }, data: { active: false } });
      if (!r.count) return bot.reply(i, await bot.tr(i.guildId, "error.notFound"), "error");
      await guildLog(bot, i.guild!, "moderation", { title: `Verwarnung #${n} entfernt`, description: `von <@${i.user.id}>`, overrideChannel: cfg.logChannel });
      return bot.reply(i, await bot.tr(i.guildId, "mod.warnRemoved", { case: n }), "ok");
    });

  const history = async (i: ChatInputCommandInteraction, onlyWarns: boolean) => {
    const cfg = (await bot.mod(i.guildId!, "moderation"))!;
    if (!hasModAccess(i.member as GuildMember, P.ModerateMembers, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
    const user = i.options.getUser("user", true);
    const [cases, notes] = await Promise.all([
      bot.db.modCase.findMany({ where: { guildId: i.guildId!, userId: user.id, ...(onlyWarns ? { type: "warn", active: true } : {}) }, orderBy: { caseNumber: "desc" }, take: 20 }),
      onlyWarns ? Promise.resolve([]) : bot.db.modNote.findMany({ where: { guildId: i.guildId!, userId: user.id }, orderBy: { createdAt: "desc" }, take: 5 }),
    ]);
    if (!cases.length && !notes.length) return bot.reply(i, await bot.tr(i.guildId, "mod.noWarnings"));
    const lines = cases.map((c) => `\`#${c.caseNumber}\` **${LABEL[c.type as CaseType] ?? c.type}**${c.active ? "" : " ~~inaktiv~~"} – ${c.reason ?? "—"} • <t:${Math.floor(c.createdAt.getTime() / 1000)}:R>`);
    const e = await bot.embed(i.guildId, { title: `${onlyWarns ? "Verwarnungen" : "Moderationshistorie"}: ${user.tag}`, description: lines.join("\n").slice(0, 4000) || "—" });
    if (notes.length) e.addFields({ name: "Notizen", value: notes.map((n) => `• ${n.content} (<@${n.authorId}>)`).join("\n").slice(0, 1024) });
    e.setThumbnail(user.displayAvatarURL());
    return i.reply({ embeds: [e], flags: 64 });
  };
  bot.command(userOpt(new SlashCommandBuilder().setName("warnings").setDescription("Aktive Verwarnungen anzeigen")).setDefaultMemberPermissions(P.ModerateMembers).setDMPermission(false).toJSON(), "moderation", (i) => history(i, true));
  bot.command(userOpt(new SlashCommandBuilder().setName("modhistory").setDescription("Moderationshistorie")).setDefaultMemberPermissions(P.ModerateMembers).setDMPermission(false).toJSON(), "moderation", (i) => history(i, false));

  bot.command(new SlashCommandBuilder().setName("note").setDescription("Interne Moderatorennotiz")
    .addUserOption((o) => o.setName("user").setDescription("Mitglied").setRequired(true))
    .addStringOption((o) => o.setName("text").setDescription("Notiz").setRequired(true).setMaxLength(1000)).setDefaultMemberPermissions(P.ModerateMembers).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const cfg = (await bot.mod(i.guildId!, "moderation"))!;
      if (!hasModAccess(i.member as GuildMember, P.ModerateMembers, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const user = i.options.getUser("user", true);
      await bot.db.modNote.create({ data: { guildId: i.guildId!, userId: user.id, authorId: i.user.id, content: i.options.getString("text", true) } });
      return bot.reply(i, await bot.tr(i.guildId, "mod.noteAdded", { target: user.tag }), "ok");
    });

  bot.command(new SlashCommandBuilder().setName("case").setDescription("Moderationsfall anzeigen oder bearbeiten")
    .addIntegerOption((o) => o.setName("number").setDescription("Fallnummer").setRequired(true).setMinValue(1))
    .addStringOption((o) => o.setName("reason").setDescription("Neuer Grund").setMaxLength(500))
    .addAttachmentOption((o) => o.setName("evidence").setDescription("Beweis anhängen")).setDefaultMemberPermissions(P.ModerateMembers).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const cfg = (await bot.mod(i.guildId!, "moderation"))!;
      if (!hasModAccess(i.member as GuildMember, P.ModerateMembers, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const n = i.options.getInteger("number", true);
      let c = await bot.db.modCase.findUnique({ where: { guildId_caseNumber: { guildId: i.guildId!, caseNumber: n } } });
      if (!c) return bot.reply(i, await bot.tr(i.guildId, "error.notFound"), "error");
      const reason = i.options.getString("reason");
      const att = i.options.getAttachment("evidence");
      if (reason || att) {
        c = await bot.db.modCase.update({ where: { id: c.id }, data: { ...(reason ? { reason } : {}), ...(att ? { evidence: { push: att.url } } : {}) } });
      }
      const e = await bot.embed(i.guildId, { title: `Fall #${c.caseNumber} – ${LABEL[c.type as CaseType] ?? c.type}` });
      e.addFields(
        { name: "Mitglied", value: `<@${c.userId}>`, inline: true }, { name: "Moderator", value: c.automatic ? "Automatisch" : `<@${c.moderatorId}>`, inline: true },
        { name: "Status", value: c.active ? "aktiv" : "inaktiv", inline: true }, { name: "Grund", value: c.reason ?? "—" },
        ...(c.evidence.length ? [{ name: "Beweise", value: c.evidence.slice(0, 5).join("\n") }] : []),
      ).setTimestamp(c.createdAt);
      return i.reply({ embeds: [e], flags: 64 });
    });

  bot.command(new SlashCommandBuilder().setName("purge").setDescription("Nachrichten löschen")
    .addIntegerOption((o) => o.setName("amount").setDescription("Anzahl (1-100)").setRequired(true).setMinValue(1).setMaxValue(100))
    .addUserOption((o) => o.setName("user").setDescription("Nur von diesem Nutzer")).setDefaultMemberPermissions(P.ManageMessages).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const cfg = (await bot.mod(i.guildId!, "moderation"))!;
      if (!hasModAccess(i.member as GuildMember, P.ManageMessages, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const n = i.options.getInteger("amount", true);
      const ch = i.channel as GuildTextBasedChannel;
      if (cfg.confirmCritical && n > 10) { if (!(await bot.confirm(i, await bot.tr(i.guildId, "confirm.purge", { count: n })))) return; }
      else await i.deferReply({ flags: 64 });
      const user = i.options.getUser("user");
      const msgs = await ch.messages.fetch({ limit: 100 });
      const two = Date.now() - 14 * 86_400_000 + 60_000;
      const targets = [...msgs.values()].filter((m) => (!user || m.author.id === user.id) && m.createdTimestamp > two && !m.pinned).slice(0, n);
      const deleted = "bulkDelete" in ch ? await ch.bulkDelete(targets, true) : null;
      const count = deleted?.size ?? 0;
      await guildLog(bot, i.guild!, "moderation", { title: "Purge", description: `${count} Nachrichten in <#${ch.id}> von <@${i.user.id}>`, overrideChannel: cfg.logChannel });
      return i.editReply({ embeds: [await bot.embed(i.guildId, { description: await bot.tr(i.guildId, "mod.purged", { count }), color: "#22C55E" })], components: [] });
    });

  bot.command(new SlashCommandBuilder().setName("slowmode").setDescription("Slowmode setzen")
    .addIntegerOption((o) => o.setName("seconds").setDescription("0-21600").setRequired(true).setMinValue(0).setMaxValue(21600)).setDefaultMemberPermissions(P.ManageChannels).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const cfg = (await bot.mod(i.guildId!, "moderation"))!;
      if (!hasModAccess(i.member as GuildMember, P.ManageChannels, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const s = i.options.getInteger("seconds", true);
      const ch = i.channel;
      if (!ch || ch.type !== ChannelType.GuildText) return bot.reply(i, await bot.tr(i.guildId, "error.generic"), "error");
      await ch.setRateLimitPerUser(s, `Slowmode von ${i.user.tag}`);
      return bot.reply(i, await bot.tr(i.guildId, "mod.slowmode", { seconds: s }), "ok");
    });

  const lock = async (i: ChatInputCommandInteraction, locked: boolean) => {
    const cfg = (await bot.mod(i.guildId!, "moderation"))!;
    if (!hasModAccess(i.member as GuildMember, P.ManageChannels, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
    const ch = i.channel;
    if (!ch || ch.type !== ChannelType.GuildText) return bot.reply(i, await bot.tr(i.guildId, "error.generic"), "error");
    await ch.permissionOverwrites.edit(i.guild!.roles.everyone, { SendMessages: locked ? false : null }, { reason: `${locked ? "Lock" : "Unlock"} von ${i.user.tag}` });
    await guildLog(bot, i.guild!, "moderation", { title: locked ? "Kanal gesperrt" : "Kanal entsperrt", description: `<#${ch.id}> von <@${i.user.id}>`, overrideChannel: cfg.logChannel });
    return bot.reply(i, await bot.tr(i.guildId, locked ? "mod.locked" : "mod.unlocked"), "ok");
  };
  bot.command(new SlashCommandBuilder().setName("lock").setDescription("Kanal sperren").setDefaultMemberPermissions(P.ManageChannels).setDMPermission(false).toJSON(), "moderation", (i) => lock(i, true));
  bot.command(new SlashCommandBuilder().setName("unlock").setDescription("Kanal entsperren").setDefaultMemberPermissions(P.ManageChannels).setDMPermission(false).toJSON(), "moderation", (i) => lock(i, false));

  bot.command(new SlashCommandBuilder().setName("nickname").setDescription("Nickname setzen")
    .addUserOption((o) => o.setName("user").setDescription("Mitglied").setRequired(true))
    .addStringOption((o) => o.setName("name").setDescription("Neuer Name (leer = zurücksetzen)").setMaxLength(32)).setDefaultMemberPermissions(P.ManageNicknames).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const user = i.options.getUser("user", true);
      const chk = await checkTarget(bot, i, P.ManageNicknames, user, true);
      if (!chk) return;
      await chk.member!.setNickname(i.options.getString("name") ?? null, `von ${i.user.tag}`);
      return bot.reply(i, "✅", "ok");
    });

  bot.command(new SlashCommandBuilder().setName("role").setDescription("Rollen verwalten")
    .addSubcommand((s) => s.setName("add").setDescription("Rolle hinzufügen").addUserOption((o) => o.setName("user").setDescription("Mitglied").setRequired(true)).addRoleOption((o) => o.setName("role").setDescription("Rolle").setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Rolle entfernen").addUserOption((o) => o.setName("user").setDescription("Mitglied").setRequired(true)).addRoleOption((o) => o.setName("role").setDescription("Rolle").setRequired(true)))
    .setDefaultMemberPermissions(P.ManageRoles).setDMPermission(false).toJSON(), "moderation",
    async (i) => {
      const cfg = (await bot.mod(i.guildId!, "moderation"))!;
      const actor = i.member as GuildMember;
      if (!hasModAccess(actor, P.ManageRoles, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const role = i.options.getRole("role", true);
      const member = await i.guild!.members.fetch(i.options.getUser("user", true).id).catch(() => null);
      if (!member) return bot.reply(i, await bot.tr(i.guildId, "error.notMember"), "error");
      const r = i.guild!.roles.cache.get(role.id)!;
      const me = i.guild!.members.me!;
      if (r.managed || me.roles.highest.comparePositionTo(r) <= 0 || (actor.id !== i.guild!.ownerId && actor.roles.highest.comparePositionTo(r) <= 0)) {
        return bot.reply(i, await bot.tr(i.guildId, "error.hierarchy"), "error");
      }
      if (i.options.getSubcommand() === "add") await member.roles.add(r, `von ${i.user.tag}`); else await member.roles.remove(r, `von ${i.user.tag}`);
      return bot.reply(i, "✅", "ok");
    });

  // ---------- Einsprüche ----------
  bot.component("appeal", null, async (i, [guildId, caseId]) => {
    if (!i.isButton()) return;
    const exists = await bot.db.appeal.findFirst({ where: { caseId, userId: i.user.id } });
    if (exists) return i.reply({ content: await bot.tr(guildId!, "appeal.already") });
    const modal = new ModalBuilder().setCustomId(`appealm:${guildId}:${caseId}`).setTitle(await bot.tr(guildId!, "appeal.title"))
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("text").setLabel((await bot.tr(guildId!, "appeal.label")).slice(0, 45)).setStyle(TextInputStyle.Paragraph).setMinLength(20).setMaxLength(1500).setRequired(true)));
    return i.showModal(modal);
  });
  bot.modal("appealm", null, async (i, [guildId, caseId]) => {
    const c = await bot.db.modCase.findFirst({ where: { id: caseId, guildId, userId: i.user.id } });
    if (!c) return i.reply({ content: "Fall nicht gefunden." });
    const appeal = await bot.db.appeal.create({ data: { guildId: guildId!, caseId: c.id, userId: i.user.id, content: i.fields.getTextInputValue("text") } }).catch(() => null);
    if (!appeal) return i.reply({ content: await bot.tr(guildId!, "appeal.already") });
    const guild = bot.client.guilds.cache.get(guildId!);
    const cfg = guild ? await bot.mod(guild.id, "moderation") : null;
    if (guild && cfg?.appealChannel) {
      const e = await bot.embed(guild.id, { title: `Einspruch zu Fall #${c.caseNumber}`, description: appeal.content, color: "#F59E0B" });
      e.addFields({ name: "Nutzer", value: `<@${i.user.id}> (${i.user.tag})`, inline: true }, { name: "Maßnahme", value: LABEL[c.type as CaseType] ?? c.type, inline: true }, { name: "Grund", value: c.reason ?? "—" });
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`appealr:accept:${appeal.id}`).setLabel("Annehmen").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`appealr:deny:${appeal.id}`).setLabel("Ablehnen").setStyle(ButtonStyle.Danger),
      );
      await bot.send(guild, cfg.appealChannel, { embeds: [e], components: [row] });
    }
    return i.reply({ content: await bot.tr(guildId!, "appeal.sent") });
  });
  bot.component("appealr", "moderation", async (i, [op, appealId]) => {
    if (!i.isButton()) return;
    const cfg = (await bot.mod(i.guildId!, "moderation"))!;
    if (!hasModAccess(i.member as GuildMember, P.BanMembers, cfg.modRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
    const ap = await bot.db.appeal.findFirst({ where: { id: appealId, guildId: i.guildId!, status: "open" }, include: { modCase: true } });
    if (!ap) return bot.reply(i, await bot.tr(i.guildId, "error.notFound"), "error");
    const accept = op === "accept";
    await bot.db.appeal.update({ where: { id: ap.id }, data: { status: accept ? "accepted" : "denied", reviewerId: i.user.id } });
    if (accept) {
      await bot.db.modCase.update({ where: { id: ap.caseId }, data: { active: false } });
      if (ap.modCase.type === "ban") await i.guild!.members.unban(ap.userId, `Einspruch angenommen (${i.user.tag})`).catch(() => undefined);
      if (ap.modCase.type === "timeout") await (await i.guild!.members.fetch(ap.userId).catch(() => null))?.timeout(null, "Einspruch angenommen").catch(() => undefined);
    }
    const user = await bot.client.users.fetch(ap.userId).catch(() => null);
    await user?.send(`Dein Einspruch zu Fall #${ap.modCase.caseNumber} auf **${i.guild!.name}** wurde ${accept ? "angenommen" : "abgelehnt"}.`).catch(() => undefined);
    return i.update({ components: [], content: `${accept ? "✅ Angenommen" : "❌ Abgelehnt"} von <@${i.user.id}>` });
  });

  // ---------- Ablauf temporärer Bans ----------
  bot.every(60_000, "tempban-expiry", async () => {
    const due = await bot.db.modCase.findMany({ where: { type: "ban", active: true, expiresAt: { lte: new Date() } }, take: 50 });
    for (const c of due) {
      const guild = bot.client.guilds.cache.get(c.guildId);
      if (!guild) continue;
      await guild.members.unban(c.userId, `Temporärer Bann abgelaufen (Fall #${c.caseNumber})`).catch(() => undefined);
      await bot.db.modCase.update({ where: { id: c.id }, data: { active: false } });
      const cfg = await bot.mod(guild.id, "moderation");
      await guildLog(bot, guild, "moderation", { title: "Temporärer Bann abgelaufen", description: `<@${c.userId}> • Fall #${c.caseNumber}`, overrideChannel: cfg?.logChannel });
    }
    await bot.db.modCase.updateMany({ where: { type: "timeout", active: true, expiresAt: { lte: new Date() } }, data: { active: false } });
  });
}
