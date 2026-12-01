import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ModalBuilder, PermissionFlagsBits, SlashCommandBuilder, StringSelectMenuBuilder,
  TextInputBuilder, TextInputStyle, type GuildMember, type Message, type TextChannel,
} from "discord.js";
import { nextCounter } from "@liverylab/database";
import { BRAND_NAME, drawWinners, levelFromXp, neutralizeMassMentions, renderTemplate, rollXp, type ModuleConfig } from "@liverylab/shared";
import { hasModAccess, safeRoles, type Bot } from "../core/bot";
import { guildLog } from "../core/guildlog";

const isoWeek = (d = new Date()) => {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${Math.ceil(((t.getTime() - y.getTime()) / 86_400_000 + 1) / 7)}`;
};
const month = () => new Date().toISOString().slice(0, 7);

// ===================== Rollenmenüs =====================
export function setupRoleMenus(bot: Bot) {
  bot.publisher("rolemenus", async (guild, cfg, index) => {
    const menus = cfg.menus as { channel: string | null; title: string; description: string; mode: string; roles: string[]; exclusive: boolean; maxSelect: number; requiredRole: string | null }[];
    const targets = index === undefined ? menus.map((m, k) => [m, k] as const) : [[menus[index]!, index] as const];
    const urls: string[] = [];
    for (const [m, k] of targets) {
      if (!m?.channel || !m.roles.length) continue;
      const roles = m.roles.map((r) => guild.roles.cache.get(r)).filter((r) => !!r);
      const e = await bot.embed(guild.id, { title: m.title, description: m.description });
      const rows = m.mode === "select"
        ? [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId(`rm:sel:${k}`).setPlaceholder("Rollen wählen").setMinValues(0)
          .setMaxValues(m.exclusive ? 1 : Math.min(m.maxSelect, roles.length)).addOptions(roles.map((r) => ({ label: r.name.slice(0, 100), value: r.id }))))]
        : Array.from({ length: Math.ceil(roles.length / 5) }, (_, row) => new ActionRowBuilder<ButtonBuilder>().addComponents(
          roles.slice(row * 5, row * 5 + 5).map((r) => new ButtonBuilder().setCustomId(`rm:btn:${k}:${r.id}`).setLabel(r.name.slice(0, 80)).setStyle(ButtonStyle.Secondary)))).slice(0, 5);
      const msg = await bot.send(guild, m.channel, { embeds: [e], components: rows });
      if (msg) urls.push(msg.url);
    }
    if (!urls.length) throw new Error("Kein Menü veröffentlicht – Kanal und Rollen prüfen");
    return urls.join(" ");
  });

  bot.component("rm", "rolemenus", async (i, [kind, idx, roleId]) => {
    const cfg = (await bot.mod(i.guildId!, "rolemenus"))!;
    const menu = (cfg.menus as { roles: string[]; exclusive: boolean; maxSelect: number; requiredRole: string | null }[])[Number(idx)];
    if (!menu) return bot.reply(i, await bot.tr(i.guildId, "error.notFound"), "error");
    const member = i.member as GuildMember;
    if (menu.requiredRole && !member.roles.cache.has(menu.requiredRole)) return bot.reply(i, await bot.tr(i.guildId, "rolemenu.required", { role: `<@&${menu.requiredRole}>` }), "error");
    if (kind === "btn" && i.isButton()) {
      if (!menu.roles.includes(roleId!)) return;
      const has = member.roles.cache.has(roleId!);
      const others = menu.exclusive ? menu.roles.filter((r) => r !== roleId) : [];
      if (!has && !menu.exclusive && menu.roles.filter((r) => member.roles.cache.has(r)).length >= menu.maxSelect) return bot.reply(i, `Maximal ${menu.maxSelect} Rollen.`, "error");
      await safeRoles(member, has ? [] : [roleId], has ? [roleId] : others, "Rollenmenü");
      return bot.reply(i, await bot.tr(i.guildId, has ? "rolemenu.removed" : "rolemenu.added", { role: `<@&${roleId}>` }), "ok");
    }
    if (kind === "sel" && i.isStringSelectMenu()) {
      const chosen = i.values.filter((v) => menu.roles.includes(v)).slice(0, menu.exclusive ? 1 : menu.maxSelect);
      await safeRoles(member, chosen, menu.roles.filter((r) => !chosen.includes(r)), "Rollenmenü");
      return bot.reply(i, await bot.tr(i.guildId, "rolemenu.updated"), "ok");
    }
  });
}

// ===================== Leveling =====================
const xpCooldown = new Map<string, number>();
const voiceJoin = new Map<string, number>();

async function addXp(bot: Bot, guildId: string, userId: string, amount: number, voiceMinutes = 0) {
  const w = isoWeek(), mo = month();
  const cur = await bot.db.memberXp.findUnique({ where: { guildId_userId: { guildId, userId } } });
  const weekly = cur?.periodWeek === w ? cur.weeklyXp + amount : amount;
  const monthly = cur?.periodMonth === mo ? cur.monthlyXp + amount : amount;
  const row = await bot.db.memberXp.upsert({
    where: { guildId_userId: { guildId, userId } },
    create: { guildId, userId, xp: amount, weeklyXp: amount, monthlyXp: amount, messages: voiceMinutes ? 0 : 1, voiceMinutes, periodWeek: w, periodMonth: mo },
    update: { xp: { increment: amount }, weeklyXp: weekly, monthlyXp: monthly, messages: { increment: voiceMinutes ? 0 : 1 }, voiceMinutes: { increment: voiceMinutes }, lastXpAt: new Date(), periodWeek: w, periodMonth: mo },
  });
  return { before: levelFromXp(row.xp - amount).level, after: levelFromXp(row.xp).level };
}

async function levelRewards(bot: Bot, member: GuildMember, cfg: ModuleConfig, level: number) {
  const rewards = (cfg.levelRoles as { level: number; role: string | null }[]).filter((r) => r.role);
  const earned = rewards.filter((r) => r.level <= level);
  if (!earned.length) return;
  const top = earned.sort((a, b) => b.level - a.level)[0]!;
  const add = cfg.stackRoles ? earned.map((r) => r.role) : [top.role];
  const remove = cfg.stackRoles ? [] : rewards.filter((r) => r.role !== top.role).map((r) => r.role);
  await safeRoles(member, add, remove, `Level ${level}`);
}

function multiplier(cfg: ModuleConfig, member: GuildMember, channelId: string) {
  let pct = 100;
  for (const m of cfg.multipliers as { role: string | null; channel: string | null; percent: number }[]) {
    if ((m.role && member.roles.cache.has(m.role)) || (m.channel && m.channel === channelId)) pct = Math.max(pct, m.percent);
  }
  return pct;
}

export function setupLeveling(bot: Bot) {
  bot.on("messageCreate", async (msg) => {
    if (!msg.inGuild() || msg.author.bot || !msg.member) return;
    bot.stats.inc(msg.guildId, "messages");
    const cfg = await bot.mod(msg.guildId, "leveling");
    if (!cfg) return;
    if ((cfg.noXpChannels as string[]).includes(msg.channelId) || (msg.channel.isThread() && (cfg.noXpChannels as string[]).includes(msg.channel.parentId ?? ""))) return;
    if (msg.member.roles.cache.some((r) => (cfg.noXpRoles as string[]).includes(r.id))) return;
    if (msg.content.trim().length < cfg.minMessageLength && !msg.attachments.size) return;
    const key = `${msg.guildId}:${msg.author.id}`;
    if (Date.now() - (xpCooldown.get(key) ?? 0) < cfg.cooldownSeconds * 1000) return;
    xpCooldown.set(key, Date.now());
    const amount = rollXp(cfg.xpMin, cfg.xpMax, multiplier(cfg, msg.member, msg.channelId));
    if (amount <= 0) return;
    const r = await addXp(bot, msg.guildId, msg.author.id, amount);
    if (r.after > r.before) {
      await levelRewards(bot, msg.member, cfg, r.after);
      if (cfg.announce) {
        const text = neutralizeMassMentions(renderTemplate(cfg.levelUpMessage, { user: `<@${msg.author.id}>`, username: msg.author.username, level: r.after, server: msg.guild.name }));
        await bot.send(msg.guild, cfg.announceChannel ?? msg.channelId, { embeds: [await bot.embed(msg.guildId, { description: text, color: "#D946EF" })], allowedMentions: { users: [msg.author.id] } });
      }
    }
  });

  bot.on("voiceStateUpdate", async (o, n) => {
    if (n.member?.user.bot) return;
    const key = `${n.guild.id}:${n.id}`;
    if (!o.channelId && n.channelId) voiceJoin.set(key, Date.now());
    if (o.channelId && !n.channelId) {
      const start = voiceJoin.get(key);
      voiceJoin.delete(key);
      if (!start) return;
      const minutes = Math.floor((Date.now() - start) / 60_000);
      if (minutes < 1) return;
      bot.stats.inc(n.guild.id, "voiceMinutes", minutes);
      const cfg = await bot.mod(n.guild.id, "leveling");
      if (!cfg?.voiceEnabled || !n.member) return;
      const r = await addXp(bot, n.guild.id, n.id, Math.min(minutes, 720) * cfg.voiceXpPerMinute, minutes);
      if (r.after > r.before) await levelRewards(bot, n.member, cfg, r.after);
    }
  });

  bot.command(new SlashCommandBuilder().setName("rank").setDescription("Level und XP anzeigen").setDMPermission(false).addUserOption((o) => o.setName("user").setDescription("Mitglied")).toJSON(), "leveling", async (i) => {
    const user = i.options.getUser("user") ?? i.user;
    const row = await bot.db.memberXp.findUnique({ where: { guildId_userId: { guildId: i.guildId!, userId: user.id } } });
    if (!row) return bot.reply(i, await bot.tr(i.guildId, "level.noData"));
    const rank = (await bot.db.memberXp.count({ where: { guildId: i.guildId!, xp: { gt: row.xp } } })) + 1;
    const lv = levelFromXp(row.xp);
    const pct = Math.round((lv.current / lv.needed) * 20);
    const e = await bot.embed(i.guildId, { title: user.displayName, description: `${await bot.tr(i.guildId, "level.rank", { level: lv.level, current: lv.current, needed: lv.needed, rank })}\n\`${"█".repeat(pct)}${"░".repeat(20 - pct)}\`` });
    e.setThumbnail(user.displayAvatarURL()).addFields({ name: "Gesamt-XP", value: String(row.xp), inline: true }, { name: "Nachrichten", value: String(row.messages), inline: true }, { name: "Voice-Minuten", value: String(row.voiceMinutes), inline: true });
    return i.reply({ embeds: [e] });
  });

  bot.command(new SlashCommandBuilder().setName("leaderboard").setDescription("Rangliste").setDMPermission(false)
    .addStringOption((o) => o.setName("period").setDescription("Zeitraum").addChoices({ name: "Gesamt", value: "all" }, { name: "Woche", value: "week" }, { name: "Monat", value: "month" })).toJSON(), "leveling", async (i) => {
    const p = i.options.getString("period") ?? "all";
    const field = p === "week" ? "weeklyXp" : p === "month" ? "monthlyXp" : "xp";
    const filter = p === "week" ? { periodWeek: isoWeek() } : p === "month" ? { periodMonth: month() } : {};
    const rows = await bot.db.memberXp.findMany({ where: { guildId: i.guildId!, ...filter }, orderBy: { [field]: "desc" }, take: 10 });
    const lines = rows.map((r, k) => `**${k + 1}.** <@${r.userId}> – ${r[field]} XP (Lvl ${levelFromXp(r.xp).level})`);
    const e = await bot.embed(i.guildId, { title: `🏆 Rangliste (${p})`, description: lines.join("\n") || "—" });
    e.addFields({ name: "Online", value: `${bot.env.PUBLIC_URL}/leaderboard/${i.guildId}` });
    return i.reply({ embeds: [e], allowedMentions: { users: [] } });
  });

  bot.command(new SlashCommandBuilder().setName("xp").setDescription("XP verwalten").setDMPermission(false).setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) => s.setName("add").setDescription("XP geben").addUserOption((o) => o.setName("user").setDescription("Mitglied").setRequired(true)).addIntegerOption((o) => o.setName("amount").setDescription("Menge").setRequired(true).setMinValue(1).setMaxValue(1_000_000)))
    .addSubcommand((s) => s.setName("remove").setDescription("XP abziehen").addUserOption((o) => o.setName("user").setDescription("Mitglied").setRequired(true)).addIntegerOption((o) => o.setName("amount").setDescription("Menge").setRequired(true).setMinValue(1).setMaxValue(1_000_000)))
    .addSubcommand((s) => s.setName("reset").setDescription("XP zurücksetzen").addUserOption((o) => o.setName("user").setDescription("Mitglied (leer = ALLE)")))
    .toJSON(), "leveling", async (i) => {
    if (!(i.member as GuildMember).permissions.has(PermissionFlagsBits.ManageGuild)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
    const sub = i.options.getSubcommand();
    const user = i.options.getUser("user");
    if (sub === "reset") {
      if (!(await bot.confirm(i, user ? `XP von **${user.tag}** zurücksetzen?` : "**Alle** XP dieses Servers zurücksetzen? Das kann nicht rückgängig gemacht werden."))) return;
      const r = await bot.db.memberXp.deleteMany({ where: { guildId: i.guildId!, ...(user ? { userId: user.id } : {}) } });
      await guildLog(bot, i.guild!, "dashboard", { title: "XP zurückgesetzt", description: `${r.count} Einträge von <@${i.user.id}>` });
      return i.editReply({ embeds: [await bot.embed(i.guildId, { description: `✅ ${r.count} zurückgesetzt.`, color: "#22C55E" })], components: [] });
    }
    const amount = i.options.getInteger("amount", true) * (sub === "remove" ? -1 : 1);
    const cur = await bot.db.memberXp.findUnique({ where: { guildId_userId: { guildId: i.guildId!, userId: user!.id } } });
    const xp = Math.max(0, (cur?.xp ?? 0) + amount);
    await bot.db.memberXp.upsert({ where: { guildId_userId: { guildId: i.guildId!, userId: user!.id } }, create: { guildId: i.guildId!, userId: user!.id, xp }, update: { xp } });
    const member = await i.guild!.members.fetch(user!.id).catch(() => null);
    const cfg = (await bot.mod(i.guildId!, "leveling"))!;
    if (member) await levelRewards(bot, member, cfg, levelFromXp(xp).level);
    return bot.reply(i, `✅ ${user!.tag}: ${xp} XP (Level ${levelFromXp(xp).level})`, "ok");
  });
}

// ===================== Giveaways =====================
export async function renderGiveaway(bot: Bot, id: string) {
  const g = await bot.db.giveaway.findUnique({ where: { id }, include: { _count: { select: { entries: true } } } });
  if (!g) return null;
  const end = Math.floor(g.endsAt.getTime() / 1000);
  const req: string[] = [];
  if (g.requiredRoles.length) req.push(`Rollen: ${g.requiredRoles.map((r) => `<@&${r}>`).join(", ")}`);
  if (g.minLevel) req.push(`Mindestlevel: ${g.minLevel}`);
  if (g.minMemberDays) req.push(`Mitglied seit ${g.minMemberDays} Tagen`);
  const e = await bot.embed(g.guildId, {
    title: `🎉 ${g.prize}`, color: g.ended ? "#94A3B8" : "#EC4899",
    description: `${g.description ? g.description + "\n\n" : ""}${g.ended ? `**Gewinner:** ${g.winners.map((w) => `<@${w}>`).join(", ") || "—"}` : `${await bot.tr(g.guildId, "giveaway.ends")}: <t:${end}:R>`}${g.paused ? "\n⏸️ Pausiert" : ""}`,
  });
  e.addFields({ name: await bot.tr(g.guildId, "giveaway.winners"), value: String(g.winnerCount), inline: true }, { name: await bot.tr(g.guildId, "giveaway.entries"), value: String(g._count.entries), inline: true }, { name: "Host", value: `<@${g.hostId}>`, inline: true });
  if (req.length) e.addFields({ name: "Bedingungen", value: req.join("\n") });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`gw:enter:${g.id}`).setLabel(await bot.tr(g.guildId, "giveaway.enter")).setEmoji("🎉").setStyle(ButtonStyle.Success).setDisabled(g.ended || g.paused));
  return { g, payload: { embeds: [e], components: [row] } };
}

export async function endGiveaway(bot: Bot, id: string, reroll = false) {
  const g = await bot.db.giveaway.findUnique({ where: { id }, include: { entries: true } });
  if (!g || (g.ended && !reroll)) return null;
  const guild = bot.client.guilds.cache.get(g.guildId);
  if (!guild) return null;
  // Gültigkeit beim Ziehen erneut prüfen (Mitglied noch da)
  const valid = [];
  for (const e of g.entries) if (await guild.members.fetch(e.userId).catch(() => null)) valid.push({ userId: e.userId, entries: e.entries });
  const winners = drawWinners(valid, g.winnerCount, reroll ? g.winners : []);
  const drawLog = { at: new Date().toISOString(), pool: valid.length, totalEntries: valid.reduce((s, e) => s + e.entries, 0), reroll, previous: g.winners, winners, method: "crypto.getRandomValues, gewichtet ohne Zurücklegen" };
  await bot.db.giveaway.update({ where: { id }, data: { ended: true, winners, drawLog } });
  const r = await renderGiveaway(bot, id);
  const ch = guild.channels.cache.get(g.channelId) as TextChannel | undefined;
  if (ch && g.messageId && r) await ch.messages.edit(g.messageId, r.payload).catch(() => undefined);
  const text = winners.length ? await bot.tr(guild.id, "giveaway.ended", { winners: winners.map((w) => `<@${w}>`).join(", ") }) : await bot.tr(guild.id, "giveaway.noWinners");
  await bot.send(guild, g.channelId, { content: `${text} **${g.prize}**`, allowedMentions: { users: winners } });
  const cfg = await bot.mod(guild.id, "giveaways");
  if (cfg?.dmWinners) for (const w of winners) await (await bot.client.users.fetch(w).catch(() => null))?.send(`🎉 Du hast **${g.prize}** auf **${guild.name}** gewonnen!\n-# ${BRAND_NAME}`).catch(() => undefined);
  return winners;
}

export function setupGiveaways(bot: Bot) {
  bot.command(new SlashCommandBuilder().setName("giveaway").setDescription("Giveaways verwalten").setDMPermission(false)
    .addSubcommand((s) => s.setName("start").setDescription("Giveaway starten")
      .addStringOption((o) => o.setName("prize").setDescription("Gewinn").setRequired(true).setMaxLength(200))
      .addStringOption((o) => o.setName("duration").setDescription("z. B. 1d, 12h").setRequired(true).setMaxLength(20))
      .addIntegerOption((o) => o.setName("winners").setDescription("Anzahl Gewinner").setMinValue(1).setMaxValue(50))
      .addRoleOption((o) => o.setName("required_role").setDescription("Benötigte Rolle"))
      .addIntegerOption((o) => o.setName("min_level").setDescription("Mindestlevel").setMinValue(0))
      .addIntegerOption((o) => o.setName("min_days").setDescription("Mindestmitgliedschaft in Tagen").setMinValue(0)))
    .addSubcommand((s) => s.setName("end").setDescription("Sofort beenden").addStringOption((o) => o.setName("id").setDescription("Nachrichten-ID").setRequired(true)))
    .addSubcommand((s) => s.setName("reroll").setDescription("Neu ziehen").addStringOption((o) => o.setName("id").setDescription("Nachrichten-ID").setRequired(true)))
    .addSubcommand((s) => s.setName("pause").setDescription("Pausieren/fortsetzen").addStringOption((o) => o.setName("id").setDescription("Nachrichten-ID").setRequired(true)))
    .toJSON(), "giveaways", async (i) => {
    const cfg = (await bot.mod(i.guildId!, "giveaways"))!;
    if (!hasModAccess(i.member as GuildMember, PermissionFlagsBits.ManageGuild, cfg.managerRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
    const sub = i.options.getSubcommand();
    if (sub === "start") {
      const { parseDuration } = await import("@liverylab/shared");
      const sec = parseDuration(i.options.getString("duration", true));
      if (!sec || sec > 60 * 86400) return bot.reply(i, await bot.tr(i.guildId, "error.invalidDuration"), "error");
      const req = i.options.getRole("required_role");
      const g = await bot.db.giveaway.create({ data: {
        guildId: i.guildId!, channelId: i.channelId, prize: i.options.getString("prize", true), winnerCount: i.options.getInteger("winners") ?? 1,
        hostId: i.user.id, endsAt: new Date(Date.now() + sec * 1000), requiredRoles: req ? [req.id] : [], minLevel: i.options.getInteger("min_level") ?? 0, minMemberDays: i.options.getInteger("min_days") ?? 0,
      } });
      const r = (await renderGiveaway(bot, g.id))!;
      const msg = await bot.send(i.guild!, i.channelId, r.payload);
      if (!msg) { await bot.db.giveaway.delete({ where: { id: g.id } }); return bot.reply(i, await bot.tr(i.guildId, "error.botNoPermission", { perm: "SendMessages" }), "error"); }
      await bot.db.giveaway.update({ where: { id: g.id }, data: { messageId: msg.id } });
      return bot.reply(i, "✅ Giveaway gestartet.", "ok");
    }
    const g = await bot.db.giveaway.findFirst({ where: { guildId: i.guildId!, messageId: i.options.getString("id", true) } });
    if (!g) return bot.reply(i, await bot.tr(i.guildId, "error.notFound"), "error");
    if (sub === "pause") {
      await bot.db.giveaway.update({ where: { id: g.id }, data: { paused: !g.paused } });
      const r = (await renderGiveaway(bot, g.id))!;
      await (i.guild!.channels.cache.get(g.channelId) as TextChannel | undefined)?.messages.edit(g.messageId!, r.payload).catch(() => undefined);
      return bot.reply(i, g.paused ? "▶️ Fortgesetzt." : "⏸️ Pausiert.", "ok");
    }
    await i.deferReply({ flags: 64 });
    const w = await endGiveaway(bot, g.id, sub === "reroll");
    return i.editReply({ embeds: [await bot.embed(i.guildId, { description: w ? `✅ ${w.length} Gewinner gezogen.` : "Nicht möglich.", color: "#22C55E" })] });
  });

  bot.component("gw", "giveaways", async (i, [, id]) => {
    if (!i.isButton()) return;
    const g = await bot.db.giveaway.findFirst({ where: { id, guildId: i.guildId! } });
    if (!g || g.ended || g.paused) return bot.reply(i, await bot.tr(i.guildId, "error.notFound"), "error");
    const member = i.member as GuildMember;
    const existing = await bot.db.giveawayEntry.findUnique({ where: { giveawayId_userId: { giveawayId: g.id, userId: i.user.id } } });
    if (existing) {
      await bot.db.giveawayEntry.delete({ where: { giveawayId_userId: { giveawayId: g.id, userId: i.user.id } } });
      return bot.reply(i, await bot.tr(i.guildId, "giveaway.left"));
    }
    const fails: string[] = [];
    if (g.requiredRoles.length && !g.requiredRoles.some((r) => member.roles.cache.has(r))) fails.push("Rolle");
    if (g.excludedRoles.some((r) => member.roles.cache.has(r))) fails.push("ausgeschlossene Rolle");
    if (g.minMemberDays && (Date.now() - (member.joinedTimestamp ?? Date.now())) / 86_400_000 < g.minMemberDays) fails.push(`Mitgliedschaft ${g.minMemberDays} Tage`);
    if (g.minLevel) {
      const xp = await bot.db.memberXp.findUnique({ where: { guildId_userId: { guildId: g.guildId, userId: i.user.id } } });
      if (levelFromXp(xp?.xp ?? 0).level < g.minLevel) fails.push(`Level ${g.minLevel}`);
    }
    if (fails.length) return bot.reply(i, await bot.tr(i.guildId, "giveaway.req", { req: fails.join(", ") }), "error");
    const cfg = (await bot.mod(i.guildId!, "giveaways"))!;
    const entries = 1 + (cfg.bonusEntries as { role: string | null; entries: number }[]).filter((b) => b.role && member.roles.cache.has(b.role)).reduce((s, b) => s + b.entries, 0);
    await bot.db.giveawayEntry.create({ data: { giveawayId: g.id, userId: i.user.id, entries } });
    return bot.reply(i, await bot.tr(i.guildId, "giveaway.entered", { entries }), "ok");
  });

  bot.every(15_000, "giveaway-end", async () => {
    const due = await bot.db.giveaway.findMany({ where: { ended: false, paused: false, endsAt: { lte: new Date() } }, take: 20 });
    for (const g of due) await endGiveaway(bot, g.id);
  });
  // Teilnehmerzahl periodisch aktualisieren (Rate-Limit-schonend)
  bot.every(60_000, "giveaway-refresh", async () => {
    const active = await bot.db.giveaway.findMany({ where: { ended: false, messageId: { not: null } }, take: 50 });
    for (const g of active) {
      const ch = bot.client.guilds.cache.get(g.guildId)?.channels.cache.get(g.channelId) as TextChannel | undefined;
      const r = await renderGiveaway(bot, g.id);
      if (ch && r) await ch.messages.edit(g.messageId!, r.payload).catch(() => undefined);
    }
  });
}

// ===================== Vorschläge =====================
const STATUS: Record<string, { label: string; color: string }> = {
  open: { label: "Offen", color: "#8B5CF6" }, review: { label: "In Prüfung", color: "#F59E0B" }, planned: { label: "In Entwicklung", color: "#6D28D9" },
  accepted: { label: "Angenommen", color: "#22C55E" }, denied: { label: "Abgelehnt", color: "#EF4444" }, implemented: { label: "Umgesetzt", color: "#D946EF" },
};

async function renderSuggestion(bot: Bot, id: string) {
  const s = (await bot.db.suggestion.findUnique({ where: { id } }))!;
  const cfg = await bot.mod(s.guildId, "suggestions");
  const st = STATUS[s.status] ?? STATUS.open!;
  const e = await bot.embed(s.guildId, { title: `Vorschlag #${s.number}`, description: s.content, color: st.color });
  e.addFields({ name: "Status", value: st.label, inline: true }, { name: "👍 / 👎", value: `${s.up} / ${s.down}`, inline: true });
  if (!cfg?.anonymous) e.addFields({ name: "Von", value: `<@${s.authorId}>`, inline: true });
  if (s.reason) e.addFields({ name: "Begründung des Teams", value: s.reason });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`sg:up:${s.id}`).setEmoji("👍").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`sg:down:${s.id}`).setEmoji("👎").setStyle(ButtonStyle.Danger),
  );
  return { s, payload: { embeds: [e], components: ["denied", "implemented"].includes(s.status) ? [] : [row] } };
}

export function setupSuggestions(bot: Bot) {
  bot.command(new SlashCommandBuilder().setName("suggest").setDescription("Vorschlag einreichen").setDMPermission(false)
    .addStringOption((o) => o.setName("text").setDescription("Dein Vorschlag").setRequired(true).setMaxLength(2000)).toJSON(), "suggestions", async (i) => {
    const cfg = (await bot.mod(i.guildId!, "suggestions"))!;
    if (!cfg.channel) return bot.reply(i, await bot.tr(i.guildId, "suggest.off"), "error");
    const number = await nextCounter(bot.db, i.guildId!, "suggestion");
    const s = await bot.db.suggestion.create({ data: { guildId: i.guildId!, number, authorId: i.user.id, content: neutralizeMassMentions(i.options.getString("text", true)), channelId: cfg.channel } });
    const r = await renderSuggestion(bot, s.id);
    const msg = await bot.send(i.guild!, cfg.channel, { ...r.payload, allowedMentions: { users: [] } });
    if (!msg) { await bot.db.suggestion.delete({ where: { id: s.id } }); return bot.reply(i, await bot.tr(i.guildId, "error.botNoPermission", { perm: "SendMessages" }), "error"); }
    let threadId: string | null = null;
    if (cfg.createThreads && msg.channel.type === ChannelType.GuildText) threadId = (await msg.startThread({ name: `Vorschlag #${number}` }).catch(() => null))?.id ?? null;
    await bot.db.suggestion.update({ where: { id: s.id }, data: { messageId: msg.id, threadId } });
    return bot.reply(i, await bot.tr(i.guildId, "suggest.created"), "ok");
  });

  bot.component("sg", "suggestions", async (i, [dir, id]) => {
    if (!i.isButton()) return;
    const value = dir === "up" ? 1 : -1;
    const s = await bot.db.suggestion.findFirst({ where: { id, guildId: i.guildId! } });
    if (!s) return;
    const prev = await bot.db.suggestionVote.findUnique({ where: { suggestionId_userId: { suggestionId: s.id, userId: i.user.id } } });
    await bot.db.$transaction(async (tx) => {
      if (prev?.value === value) await tx.suggestionVote.delete({ where: { suggestionId_userId: { suggestionId: s.id, userId: i.user.id } } });
      else await tx.suggestionVote.upsert({ where: { suggestionId_userId: { suggestionId: s.id, userId: i.user.id } }, create: { suggestionId: s.id, userId: i.user.id, value }, update: { value } });
      const votes = await tx.suggestionVote.groupBy({ by: ["value"], where: { suggestionId: s.id }, _count: true });
      await tx.suggestion.update({ where: { id: s.id }, data: { up: votes.find((v) => v.value === 1)?._count ?? 0, down: votes.find((v) => v.value === -1)?._count ?? 0 } });
    });
    const r = await renderSuggestion(bot, s.id);
    return i.update(r.payload);
  });

  bot.command(new SlashCommandBuilder().setName("suggestion").setDescription("Vorschlagsstatus setzen").setDMPermission(false)
    .addIntegerOption((o) => o.setName("number").setDescription("Nummer").setRequired(true).setMinValue(1))
    .addStringOption((o) => o.setName("status").setDescription("Status").setRequired(true).addChoices(...Object.entries(STATUS).map(([value, v]) => ({ name: v.label, value }))))
    .addStringOption((o) => o.setName("reason").setDescription("Begründung").setMaxLength(1000)).toJSON(), "suggestions", async (i) => {
    const cfg = (await bot.mod(i.guildId!, "suggestions"))!;
    if (!hasModAccess(i.member as GuildMember, PermissionFlagsBits.ManageGuild, cfg.reviewRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
    const s = await bot.db.suggestion.findUnique({ where: { guildId_number: { guildId: i.guildId!, number: i.options.getInteger("number", true) } } });
    if (!s) return bot.reply(i, await bot.tr(i.guildId, "error.notFound"), "error");
    const status = i.options.getString("status", true);
    await bot.db.suggestion.update({ where: { id: s.id }, data: { status, reason: i.options.getString("reason") ?? s.reason } });
    const r = await renderSuggestion(bot, s.id);
    if (s.messageId) await (i.guild!.channels.cache.get(s.channelId) as TextChannel | undefined)?.messages.edit(s.messageId, r.payload).catch(() => undefined);
    if (cfg.dmOnStatus) await (await bot.client.users.fetch(s.authorId).catch(() => null))?.send(`${i.guild!.name} – Vorschlag #${s.number}: ${await bot.tr(i.guildId, "suggest.status", { status: STATUS[status]!.label })}`).catch(() => undefined);
    return bot.reply(i, "✅", "ok");
  });
}

// ===================== Bewerbungen =====================
interface Form { name: string; questions: string[]; reviewChannel: string | null; reviewRoles: string[]; acceptRole: string | null; cooldownDays: number; requiredRole: string | null }
const drafts = new Map<string, { form: number; answers: string[]; at: number }>();

export function setupApplications(bot: Bot) {
  bot.publisher("applications", async (guild, cfg) => {
    const forms = cfg.forms as Form[];
    if (!cfg.panelChannel || !forms.length) throw new Error("Panel-Kanal und mindestens ein Formular nötig");
    const e = await bot.embed(guild.id, { title: cfg.panelTitle, description: cfg.panelDescription });
    const row = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId("ap:pick").setPlaceholder("Stelle wählen").addOptions(forms.slice(0, 25).map((f, k) => ({ label: f.name.slice(0, 100), value: String(k) }))));
    const m = await bot.send(guild, cfg.panelChannel, { embeds: [e], components: [row] });
    if (!m) throw new Error("Senden fehlgeschlagen (Rechte?)");
    return m.url;
  });

  const modalFor = (formIdx: number, form: Form, step: number) => {
    const qs = form.questions.slice(step * 5, step * 5 + 5);
    const total = Math.ceil(form.questions.length / 5);
    const m = new ModalBuilder().setCustomId(`apm:${formIdx}:${step}`).setTitle(`${form.name} (${step + 1}/${total})`.slice(0, 45));
    qs.forEach((q, k) => m.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(`a${k}`).setLabel(q.slice(0, 45)).setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true))));
    return m;
  };

  bot.component("ap", "applications", async (i, [op, a, b]) => {
    const cfg = (await bot.mod(i.guildId!, "applications"))!;
    const forms = cfg.forms as Form[];
    if (op === "pick" && i.isStringSelectMenu()) {
      const idx = Number(i.values[0]);
      const form = forms[idx];
      if (!form) return;
      const member = i.member as GuildMember;
      if (form.requiredRole && !member.roles.cache.has(form.requiredRole)) return bot.reply(i, await bot.tr(i.guildId, "rolemenu.required", { role: `<@&${form.requiredRole}>` }), "error");
      if (form.cooldownDays > 0) {
        const last = await bot.db.application.findFirst({ where: { guildId: i.guildId!, userId: i.user.id, form: form.name }, orderBy: { createdAt: "desc" } });
        const until = last ? last.createdAt.getTime() + form.cooldownDays * 86_400_000 : 0;
        if (until > Date.now()) return bot.reply(i, await bot.tr(i.guildId, "apply.cooldown", { date: `<t:${Math.floor(until / 1000)}:f>` }), "error");
      }
      drafts.set(`${i.guildId}:${i.user.id}`, { form: idx, answers: [], at: Date.now() });
      return i.showModal(modalFor(idx, form, 0));
    }
    if (op === "next" && i.isButton()) {
      const form = forms[Number(a)];
      if (!form) return;
      return i.showModal(modalFor(Number(a), form, Number(b)));
    }
    if ((op === "accept" || op === "deny" || op === "wait" || op === "interview") && i.isButton()) {
      const app = await bot.db.application.findFirst({ where: { id: a, guildId: i.guildId! } });
      if (!app) return;
      const form = forms.find((f) => f.name === app.form);
      if (!hasModAccess(i.member as GuildMember, PermissionFlagsBits.ManageRoles, form?.reviewRoles ?? [])) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const status = { accept: "accepted", deny: "denied", wait: "waitlist", interview: "interview" }[op];
      await bot.db.application.update({ where: { id: app.id }, data: { status, reviewerId: i.user.id } });
      const member = await i.guild!.members.fetch(app.userId).catch(() => null);
      if (op === "accept" && member && form?.acceptRole) await safeRoles(member, [form.acceptRole], [], "Bewerbung angenommen");
      if (op === "accept" || op === "deny") await member?.send(await bot.tr(i.guildId, op === "accept" ? "apply.accepted" : "apply.denied", { form: app.form, server: i.guild!.name })).catch(() => undefined);
      await guildLog(bot, i.guild!, "applications", { title: `Bewerbung ${status}`, description: `<@${app.userId}> • ${app.form} • von <@${i.user.id}>`, userId: app.userId });
      return i.update({ content: `**Status:** ${status} (von <@${i.user.id}>)`, components: op === "accept" || op === "deny" ? [] : i.message.components as never });
    }
  });

  bot.modal("apm", "applications", async (i, [formIdx, stepS]) => {
    const cfg = (await bot.mod(i.guildId!, "applications"))!;
    const form = (cfg.forms as Form[])[Number(formIdx)];
    const key = `${i.guildId}:${i.user.id}`;
    const d = drafts.get(key);
    if (!form || !d || d.form !== Number(formIdx)) return bot.reply(i, await bot.tr(i.guildId, "error.generic"), "error");
    const step = Number(stepS);
    const qs = form.questions.slice(step * 5, step * 5 + 5);
    qs.forEach((_, k) => { d.answers[step * 5 + k] = i.fields.getTextInputValue(`a${k}`); });
    const total = Math.ceil(form.questions.length / 5);
    if (step + 1 < total) {
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(`ap:next:${formIdx}:${step + 1}`).setLabel(await bot.tr(i.guildId, "apply.next", { step: step + 2, total })).setStyle(ButtonStyle.Primary));
      return i.reply({ components: [row], flags: 64 });
    }
    drafts.delete(key);
    const answers = Object.fromEntries(form.questions.map((q, k) => [q, d.answers[k] ?? ""]));
    const app = await bot.db.application.create({ data: { guildId: i.guildId!, form: form.name, userId: i.user.id, answers, channelId: form.reviewChannel } });
    const e = await bot.embed(i.guildId, { title: `Bewerbung: ${form.name}`, description: `<@${i.user.id}> (${i.user.tag})` });
    for (const [q, a] of Object.entries(answers)) e.addFields({ name: q.slice(0, 256), value: a.slice(0, 1024) || "—" });
    e.setThumbnail(i.user.displayAvatarURL());
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`ap:accept:${app.id}`).setLabel("Annehmen").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`ap:interview:${app.id}`).setLabel("Interview").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`ap:wait:${app.id}`).setLabel("Warteliste").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`ap:deny:${app.id}`).setLabel("Ablehnen").setStyle(ButtonStyle.Danger),
    );
    const msg = await bot.send(i.guild!, form.reviewChannel, { embeds: [e], components: [row] });
    if (msg) await bot.db.application.update({ where: { id: app.id }, data: { messageId: msg.id } });
    return bot.reply(i, await bot.tr(i.guildId, "apply.sent"), "ok");
  });

  bot.every(10 * 60_000, "application-drafts", async () => { for (const [k, d] of drafts) if (Date.now() - d.at > 3600_000) drafts.delete(k); });
}

// ===================== Teamlisten =====================
const teamListTimers = new Map<string, NodeJS.Timeout>();

async function renderTeamList(bot: Bot, guildId: string, list: { title: string; roles: string[]; hideEmpty: boolean; bannerUrl: string }) {
  const guild = bot.client.guilds.cache.get(guildId)!;
  const e = await bot.embed(guildId, { title: list.title });
  for (const r of list.roles) {
    const role = guild.roles.cache.get(r);
    if (!role) continue;
    const members = role.members.map((m) => `<@${m.id}>`);
    if (!members.length && list.hideEmpty) continue;
    e.addFields({ name: `${role.name} (${members.length})`, value: members.join("\n").slice(0, 1024) || "—" });
  }
  const { isSafeHttpsUrlSync } = await import("@liverylab/security");
  if (list.bannerUrl && isSafeHttpsUrlSync(list.bannerUrl)) e.setImage(list.bannerUrl);
  e.setTimestamp();
  return e;
}

export function setupTeamLists(bot: Bot) {
  bot.publisher("teamlists", async (guild, cfg, index) => {
    await guild.members.fetch().catch(() => undefined);
    const lists = cfg.lists as { channel: string | null; title: string; roles: string[]; hideEmpty: boolean; bannerUrl: string }[];
    const urls: string[] = [];
    for (const [k, l] of lists.entries()) {
      if (index !== undefined && k !== index) continue;
      if (!l.channel) continue;
      const msg = await bot.send(guild, l.channel, { embeds: [await renderTeamList(bot, guild.id, l)], allowedMentions: { users: [] } });
      if (msg) {
        urls.push(msg.url);
        await bot.db.scheduledState.deleteMany({ where: { guildId: guild.id, key: { startsWith: `teamlist:${k}:` } } });
        await bot.db.scheduledState.create({ data: { guildId: guild.id, key: `teamlist:${k}:${msg.channelId}:${msg.id}`, lastSentAt: new Date() } });
      }
    }
    if (!urls.length) throw new Error("Keine Liste veröffentlicht – Kanal prüfen");
    return urls.join(" ");
  });

  const refresh = async (guildId: string) => {
    const cfg = await bot.mod(guildId, "teamlists");
    if (!cfg) return;
    const states = await bot.db.scheduledState.findMany({ where: { guildId, key: { startsWith: "teamlist:" } } });
    const guild = bot.client.guilds.cache.get(guildId);
    if (!guild) return;
    for (const s of states) {
      const [, idx, channelId, messageId] = s.key.split(":");
      const list = (cfg.lists as { title: string; roles: string[]; hideEmpty: boolean; bannerUrl: string }[])[Number(idx)];
      const ch = guild.channels.cache.get(channelId!) as TextChannel | undefined;
      if (!list || !ch) continue;
      const ok = await ch.messages.edit(messageId!, { embeds: [await renderTeamList(bot, guildId, list)], allowedMentions: { users: [] } }).catch(() => null);
      if (!ok) await bot.db.scheduledState.delete({ where: { guildId_key: { guildId, key: s.key } } }).catch(() => undefined);
    }
  };
  bot.on("guildMemberUpdate", async (o, n) => {
    if (o.roles.cache.size === n.roles.cache.size && o.roles.cache.every((r) => n.roles.cache.has(r.id))) return;
    if (!(await bot.mod(n.guild.id, "teamlists"))) return;
    clearTimeout(teamListTimers.get(n.guild.id));
    teamListTimers.set(n.guild.id, setTimeout(() => { teamListTimers.delete(n.guild.id); void refresh(n.guild.id); }, 15_000));
  });
}

// ===================== Kleinere Module =====================
const arCooldown = new Map<string, number>();
const ccCooldown = new Map<string, number>();

export function setupMisc(bot: Bot) {
  // ---- AFK ----
  bot.command(new SlashCommandBuilder().setName("afk").setDescription("AFK setzen").setDMPermission(false).addStringOption((o) => o.setName("reason").setDescription("Grund").setMaxLength(200)).toJSON(), "afk", async (i) => {
    const reason = neutralizeMassMentions(i.options.getString("reason") ?? "AFK");
    await bot.db.afk.upsert({ where: { guildId_userId: { guildId: i.guildId!, userId: i.user.id } }, create: { guildId: i.guildId!, userId: i.user.id, reason }, update: { reason, since: new Date() } });
    const cfg = (await bot.mod(i.guildId!, "afk"))!;
    const m = i.member as GuildMember;
    if (cfg.changeNickname && m.manageable && !m.displayName.startsWith("[AFK]")) await m.setNickname(`[AFK] ${m.displayName}`.slice(0, 32)).catch(() => undefined);
    return bot.reply(i, await bot.tr(i.guildId, "afk.set", { reason }), "ok");
  });

  bot.on("messageCreate", async (msg: Message) => {
    if (!msg.inGuild() || msg.author.bot) return;
    const gid = msg.guildId;
    // AFK
    if (await bot.mod(gid, "afk")) {
      const own = await bot.db.afk.findUnique({ where: { guildId_userId: { guildId: gid, userId: msg.author.id } } });
      if (own && Date.now() - own.since.getTime() > 10_000) {
        await bot.db.afk.delete({ where: { guildId_userId: { guildId: gid, userId: msg.author.id } } });
        if (msg.member?.manageable && msg.member.displayName.startsWith("[AFK] ")) await msg.member.setNickname(msg.member.displayName.slice(6) || null).catch(() => undefined);
        const r = await msg.reply({ content: await bot.tr(gid, "afk.back", { user: msg.author.displayName }), allowedMentions: { repliedUser: false } }).catch(() => null);
        if (r) setTimeout(() => void r.delete().catch(() => undefined), 6000);
      }
      const ids = [...msg.mentions.users.keys()].slice(0, 5);
      if (ids.length) {
        const afks = await bot.db.afk.findMany({ where: { guildId: gid, userId: { in: ids } } });
        for (const a of afks) await msg.reply({ content: await bot.tr(gid, "afk.notice", { user: `<@${a.userId}>`, reason: a.reason }), allowedMentions: { users: [], repliedUser: false } }).catch(() => undefined);
      }
    }
    // Counting
    const cnt = await bot.mod(gid, "counting");
    if (cnt?.channel === msg.channelId) {
      const n = Number(msg.content.trim());
      const st = await bot.db.countingState.upsert({ where: { guildId: gid }, create: { guildId: gid }, update: {} });
      const ok = Number.isInteger(n) && n === st.current + 1 && !(cnt.noDoubleCount && st.lastUserId === msg.author.id);
      if (ok) {
        await bot.db.countingState.update({ where: { guildId: gid }, data: { current: n, lastUserId: msg.author.id, best: Math.max(st.best, n) } });
        await msg.react("✅").catch(() => undefined);
      } else {
        await msg.react("❌").catch(() => undefined);
        if (cnt.resetOnFail) {
          await bot.db.countingState.update({ where: { guildId: gid }, data: { current: 0, lastUserId: null } });
          await msg.reply({ content: `❌ Falsch! Rekord: ${Math.max(st.best, st.current)}. Weiter mit **1**.`, allowedMentions: { repliedUser: false } }).catch(() => undefined);
        }
      }
      return;
    }
    // Auto-Antworten
    const ar = await bot.mod(gid, "autoresponder");
    if (ar) {
      const text = msg.content.toLowerCase();
      for (const [k, r] of (ar.responses as { trigger: string; match: string; response: string; cooldownSeconds: number; channels: string[] }[]).entries()) {
        const tr = r.trigger.toLowerCase().trim();
        if (!tr || !r.response) continue;
        if (r.channels.length && !r.channels.includes(msg.channelId)) continue;
        const hit = r.match === "exact" ? text.trim() === tr : r.match === "startsWith" ? text.startsWith(tr) : text.includes(tr);
        if (!hit) continue;
        const ck = `${gid}:${msg.channelId}:${k}`;
        if (Date.now() - (arCooldown.get(ck) ?? 0) < r.cooldownSeconds * 1000) break;
        arCooldown.set(ck, Date.now());
        await msg.reply({ content: neutralizeMassMentions(renderTemplate(r.response, { user: `<@${msg.author.id}>`, server: msg.guild.name })).slice(0, 2000), allowedMentions: { users: [msg.author.id], repliedUser: false } }).catch(() => undefined);
        break;
      }
    }
  });

  // ---- Starboard ----
  bot.on("messageReactionAdd", async (reaction, user) => {
    if (user.bot) return;
    if (reaction.partial) await reaction.fetch().catch(() => undefined);
    const msg = reaction.message.partial ? await reaction.message.fetch().catch(() => null) : reaction.message;
    if (!msg?.inGuild()) return;
    const cfg = await bot.mod(msg.guildId, "starboard");
    if (!cfg?.channel || msg.channelId === cfg.channel || (cfg.ignoredChannels as string[]).includes(msg.channelId)) return;
    if ((reaction.emoji.name ?? reaction.emoji.toString()) !== cfg.emoji && reaction.emoji.toString() !== cfg.emoji) return;
    const users = await reaction.users.fetch().catch(() => null);
    const count = users ? users.filter((u) => !u.bot && (cfg.selfStar || u.id !== msg.author.id)).size : reaction.count ?? 0;
    if (count < cfg.threshold) return;
    const entry = await bot.db.starboardEntry.findUnique({ where: { guildId_messageId: { guildId: msg.guildId, messageId: msg.id } } });
    const e = await bot.embed(msg.guildId, { description: msg.content.slice(0, 3800) || undefined, color: "#F59E0B" });
    e.setAuthor({ name: msg.author.displayName, iconURL: msg.author.displayAvatarURL() }).addFields({ name: "Original", value: `[Springen](${msg.url}) • <#${msg.channelId}>` }).setTimestamp(msg.createdAt);
    const img = msg.attachments.find((a) => a.contentType?.startsWith("image/"));
    if (img) e.setImage(img.url);
    const content = `${cfg.emoji} **${count}**`;
    if (entry?.starboardMessageId) {
      const ch = msg.guild.channels.cache.get(cfg.channel) as TextChannel | undefined;
      await ch?.messages.edit(entry.starboardMessageId, { content, embeds: [e] }).catch(() => undefined);
      await bot.db.starboardEntry.update({ where: { guildId_messageId: { guildId: msg.guildId, messageId: msg.id } }, data: { count } });
    } else {
      const sent = await bot.send(msg.guild, cfg.channel, { content, embeds: [e] });
      await bot.db.starboardEntry.upsert({ where: { guildId_messageId: { guildId: msg.guildId, messageId: msg.id } }, create: { guildId: msg.guildId, messageId: msg.id, starboardMessageId: sent?.id ?? null, count }, update: { count, starboardMessageId: sent?.id ?? null } });
    }
  });

  // ---- Geplante Nachrichten ----
  bot.every(60_000, "scheduled-messages", async () => {
    for (const guild of bot.client.guilds.cache.values()) {
      const cfg = await bot.mod(guild.id, "scheduled");
      if (!cfg) continue;
      for (const m of cfg.messages as { enabled: boolean; channel: string | null; content: string; embed: boolean; intervalMinutes: number }[]) {
        if (!m.enabled || !m.channel || !m.content) continue;
        const key = `sched:${m.channel}:${Buffer.from(m.content).toString("base64").slice(0, 40)}`;
        const st = await bot.db.scheduledState.findUnique({ where: { guildId_key: { guildId: guild.id, key } } });
        if (st && Date.now() - st.lastSentAt.getTime() < m.intervalMinutes * 60_000) continue;
        if (!st) { await bot.db.scheduledState.create({ data: { guildId: guild.id, key, lastSentAt: new Date() } }); continue; } // erste Ausführung nach Intervall
        const payload = m.embed ? { embeds: [await bot.embed(guild.id, { description: m.content })] } : { content: `${m.content}\n-# ${BRAND_NAME}`.slice(0, 2000) };
        await bot.send(guild, m.channel, payload);
        await bot.db.scheduledState.update({ where: { guildId_key: { guildId: guild.id, key } }, data: { lastSentAt: new Date() } });
      }
    }
  });

  // ---- Statistik-Kanäle (Discord erlaubt 2 Umbenennungen / 10 Min) ----
  bot.every(10 * 60_000, "stat-channels", async () => {
    for (const guild of bot.client.guilds.cache.values()) {
      const cfg = await bot.mod(guild.id, "statchannels");
      if (!cfg) continue;
      for (const s of cfg.channels as { channel: string | null; stat: string; template: string }[]) {
        const ch = s.channel ? guild.channels.cache.get(s.channel) : null;
        if (!ch || !("setName" in ch)) continue;
        const count = s.stat === "bots" ? guild.members.cache.filter((m) => m.user.bot).size
          : s.stat === "humans" ? guild.memberCount - guild.members.cache.filter((m) => m.user.bot).size
          : s.stat === "boosts" ? guild.premiumSubscriptionCount ?? 0 : guild.memberCount;
        const name = s.template.replace("{count}", String(count)).slice(0, 100);
        if (ch.name !== name) await ch.setName(name, "Statistik-Kanal").catch(() => undefined);
      }
    }
  });

  // ---- Geburtstage ----
  bot.command(new SlashCommandBuilder().setName("birthday").setDescription("Geburtstag speichern").setDMPermission(false)
    .addIntegerOption((o) => o.setName("day").setDescription("Tag").setRequired(true).setMinValue(1).setMaxValue(31))
    .addIntegerOption((o) => o.setName("month").setDescription("Monat").setRequired(true).setMinValue(1).setMaxValue(12)).toJSON(), "birthdays", async (i) => {
    const day = i.options.getInteger("day", true), mon = i.options.getInteger("month", true);
    const d = new Date(Date.UTC(2024, mon - 1, day));
    if (d.getUTCMonth() !== mon - 1) return bot.reply(i, await bot.tr(i.guildId, "birthday.invalid"), "error");
    await bot.db.birthday.upsert({ where: { guildId_userId: { guildId: i.guildId!, userId: i.user.id } }, create: { guildId: i.guildId!, userId: i.user.id, day, month: mon }, update: { day, month: mon } });
    return bot.reply(i, await bot.tr(i.guildId, "birthday.set", { date: `${day}.${mon}.` }), "ok");
  });
  bot.every(30 * 60_000, "birthdays", async () => {
    const now = new Date();
    const due = await bot.db.birthday.findMany({ where: { day: now.getUTCDate(), month: now.getUTCMonth() + 1, lastCelebrated: { lt: now.getUTCFullYear() } }, take: 200 });
    for (const b of due) {
      const guild = bot.client.guilds.cache.get(b.guildId);
      const cfg = guild ? await bot.mod(guild.id, "birthdays") : null;
      await bot.db.birthday.update({ where: { guildId_userId: { guildId: b.guildId, userId: b.userId } }, data: { lastCelebrated: now.getUTCFullYear() } });
      if (!guild || !cfg) continue;
      const member = await guild.members.fetch(b.userId).catch(() => null);
      if (!member) continue;
      await bot.send(guild, cfg.channel, { content: neutralizeMassMentions(renderTemplate(cfg.message, { user: `<@${b.userId}>`, server: guild.name })), allowedMentions: { users: [b.userId] } });
      if (cfg.role) {
        await safeRoles(member, [cfg.role], [], "Geburtstag");
        await bot.db.tempRole.create({ data: { guildId: guild.id, userId: b.userId, roleId: cfg.role, expiresAt: new Date(Date.now() + 86_400_000), reason: "remove" } });
      }
    }
  });

  // ---- Custom Commands (Gilden-Slash-Befehle, kein Code) ----
  bot.guildCommandHandler = async (i) => {
    const cfg = await bot.mod(i.guildId!, "customcommands");
    const cmd = (cfg?.commands as { name: string; response: string; randomResponses: string[]; embed: boolean; ephemeral: boolean; requiredRoles: string[]; channels: string[]; addRole: string | null; removeRole: string | null; cooldownSeconds: number; buttonLabel: string; buttonUrl: string }[] | undefined)?.find((c) => c.name === i.commandName);
    if (!cmd) return false;
    const member = i.member as GuildMember;
    if (cmd.requiredRoles.length && !member.roles.cache.some((r) => cmd.requiredRoles.includes(r.id))) { await bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error"); return true; }
    if (cmd.channels.length && !cmd.channels.includes(i.channelId)) { await bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error"); return true; }
    const ck = `${i.guildId}:${cmd.name}:${i.user.id}`;
    const left = cmd.cooldownSeconds * 1000 - (Date.now() - (ccCooldown.get(ck) ?? 0));
    if (left > 0) { await bot.reply(i, await bot.tr(i.guildId, "error.cooldown", { seconds: Math.ceil(left / 1000) }), "error"); return true; }
    ccCooldown.set(ck, Date.now());
    if (cmd.addRole || cmd.removeRole) await safeRoles(member, [cmd.addRole], [cmd.removeRole], `Custom Command /${cmd.name}`);
    const pool = cmd.randomResponses.filter(Boolean);
    const { randomInt } = await import("@liverylab/shared");
    const raw = pool.length ? pool[randomInt(pool.length)]! : cmd.response || "✅";
    const text = neutralizeMassMentions(renderTemplate(raw, { user: `<@${i.user.id}>`, username: i.user.username, server: i.guild!.name, membercount: i.guild!.memberCount, channel: `<#${i.channelId}>` }));
    const components = cmd.buttonLabel && cmd.buttonUrl ? [new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(cmd.buttonLabel).setURL(cmd.buttonUrl))] : [];
    const payload = cmd.embed ? { embeds: [await bot.embed(i.guildId, { description: text })], components } : { content: `${text}\n-# ${BRAND_NAME}`.slice(0, 2000), components };
    await i.reply({ ...payload, flags: cmd.ephemeral ? 64 : undefined, allowedMentions: { users: [i.user.id] } });
    return true;
  };
}
