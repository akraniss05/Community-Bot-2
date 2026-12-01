import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, ModalBuilder, OverwriteType, PermissionFlagsBits,
  SlashCommandBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle, type Guild, type GuildMember, type GuildTextBasedChannel,
  type TextChannel, type ThreadChannel, type ButtonInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction,
} from "discord.js";
import { nextCounter, Prisma, type Ticket } from "@liverylab/database";
import { renderTemplate, type ModuleConfig } from "@liverylab/shared";
import { hasModAccess, type Bot } from "../core/bot";
import { guildLog } from "../core/guildlog";

interface Category { name: string; emoji: string; description: string; category: string | null; teamRoles: string[]; questions: string[] }
const lastActivity = new Map<string, number>();

function isStaff(member: GuildMember, cfg: ModuleConfig, t?: Ticket | null) {
  const cat = t ? (cfg.categories as Category[]).find((c) => c.name === t.category) : null;
  const roles = [...(cfg.supportRoles as string[]), ...(cat?.teamRoles ?? [])];
  return hasModAccess(member, PermissionFlagsBits.ManageChannels, roles);
}

export async function buildTranscript(ch: GuildTextBasedChannel, t: Ticket) {
  const lines: string[] = [`LiveryLab Community Bot – Transcript Ticket #${t.number}`, `Kategorie: ${t.category} | Ersteller: ${t.ownerId} | Erstellt: ${t.createdAt.toISOString()}`, ""];
  let before: string | undefined;
  const all = [];
  for (let k = 0; k < 5; k++) {
    const batch = await ch.messages.fetch({ limit: 100, before }).catch(() => null);
    if (!batch?.size) break;
    all.push(...batch.values());
    before = batch.last()!.id;
  }
  for (const m of all.reverse()) {
    const att = m.attachments.size ? ` [Anhänge: ${m.attachments.map((a) => a.url).join(", ")}]` : "";
    const emb = m.embeds.length ? ` [Embed: ${m.embeds.map((e) => e.title ?? e.description?.slice(0, 80) ?? "").join(" | ")}]` : "";
    lines.push(`[${m.createdAt.toISOString()}] ${m.author.tag}: ${m.content}${att}${emb}`);
  }
  return lines.join("\n").slice(0, 500_000);
}

export function setupTickets(bot: Bot) {
  bot.publisher("tickets", async (guild, cfg) => {
    if (!cfg.panelChannel) throw new Error("Kein Panel-Kanal gesetzt");
    const cats = cfg.categories as Category[];
    if (!cats.length) throw new Error("Mindestens eine Ticket-Kategorie anlegen");
    const e = await bot.embed(guild.id, { title: cfg.panelTitle, description: cfg.panelDescription });
    const rows = cats.length <= 5
      ? [new ActionRowBuilder<ButtonBuilder>().addComponents(cats.map((c, idx) => { const b = new ButtonBuilder().setCustomId(`tk:open:${idx}`).setLabel(c.name.slice(0, 80)).setStyle(ButtonStyle.Primary); if (c.emoji) b.setEmoji(c.emoji); return b; }))]
      : [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(new StringSelectMenuBuilder().setCustomId("tk:select").setPlaceholder("Kategorie wählen").addOptions(cats.slice(0, 25).map((c, idx) => ({ label: c.name.slice(0, 100), value: String(idx), description: c.description?.slice(0, 100) || undefined, emoji: c.emoji || undefined }))))];
    const m = await bot.send(guild, cfg.panelChannel, { embeds: [e], components: rows });
    if (!m) throw new Error("Senden fehlgeschlagen (Rechte?)");
    return m.url;
  });

  async function startOpen(i: ButtonInteraction | StringSelectMenuInteraction, idx: number) {
    const cfg = (await bot.mod(i.guildId!, "tickets"))!;
    const cat = (cfg.categories as Category[])[idx];
    if (!cat) return bot.reply(i, await bot.tr(i.guildId, "error.notFound"), "error");
    const member = i.member as GuildMember;
    const bl = await bot.db.ticketBlacklist.findUnique({ where: { guildId_userId: { guildId: i.guildId!, userId: i.user.id } } });
    if (bl || member.roles.cache.some((r) => (cfg.blacklistRoles as string[]).includes(r.id))) return bot.reply(i, await bot.tr(i.guildId, "ticket.blacklisted"), "error");
    const open = await bot.db.ticket.count({ where: { guildId: i.guildId!, ownerId: i.user.id, status: "open" } });
    if (open >= cfg.maxOpenPerUser) return bot.reply(i, await bot.tr(i.guildId, "ticket.limit"), "error");
    if (cat.questions.length) {
      const modal = new ModalBuilder().setCustomId(`tkm:${idx}`).setTitle(cat.name.slice(0, 45));
      cat.questions.slice(0, 5).forEach((q, n) => modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId(`q${n}`).setLabel(q.slice(0, 45)).setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true))));
      return i.showModal(modal);
    }
    await i.deferReply({ flags: 64 });
    return createTicket(i, cfg, cat, {});
  }

  async function createTicket(i: ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction, cfg: ModuleConfig, cat: Category, answers: Record<string, string>) {
    const guild = i.guild!;
    const number = await nextCounter(bot.db, guild.id, "ticket");
    const staffRoles = [...new Set([...(cfg.supportRoles as string[]), ...cat.teamRoles])].filter((r) => guild.roles.cache.has(r));
    let channel: TextChannel | ThreadChannel;
    const name = `ticket-${String(number).padStart(4, "0")}`;
    if (cfg.mode === "thread") {
      const parent = guild.channels.cache.get(i.channelId!) as TextChannel;
      channel = await parent.threads.create({ name, type: ChannelType.PrivateThread, invitable: false, reason: `Ticket #${number}` });
      await channel.members.add(i.user.id);
    } else {
      channel = await guild.channels.create({
        name, type: ChannelType.GuildText, parent: cat.category ?? cfg.defaultCategory ?? undefined,
        permissionOverwrites: [
          { id: guild.id, type: OverwriteType.Role, deny: [PermissionFlagsBits.ViewChannel] },
          { id: i.user.id, type: OverwriteType.Member, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory] },
          { id: bot.client.user!.id, type: OverwriteType.Member, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory] },
          ...staffRoles.map((r) => ({ id: r, type: OverwriteType.Role, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] })),
        ],
        reason: `Ticket #${number} von ${i.user.tag}`,
      });
    }
    await bot.db.ticket.create({ data: { guildId: guild.id, number, channelId: channel.id, ownerId: i.user.id, category: cat.name, answers: Object.keys(answers).length ? answers : Prisma.JsonNull } });
    bot.stats.inc(guild.id, "tickets");
    const e = await bot.embed(guild.id, { title: `${cat.emoji ?? "🎫"} Ticket #${number} – ${cat.name}`, description: renderTemplate(cfg.openMessage, { user: `<@${i.user.id}>`, server: guild.name, ticket: number }) });
    for (const [q, a] of Object.entries(answers)) e.addFields({ name: q.slice(0, 256), value: a.slice(0, 1024) });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("tk:claim").setLabel("Übernehmen").setEmoji("🙋").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId("tk:close").setLabel("Schließen").setEmoji("🔒").setStyle(ButtonStyle.Danger),
    );
    await channel.send({ content: `<@${i.user.id}> ${staffRoles.map((r) => `<@&${r}>`).join(" ")}`, embeds: [e], components: [row], allowedMentions: { users: [i.user.id], roles: staffRoles } });
    await guildLog(bot, guild, "tickets", { title: `Ticket #${number} erstellt`, description: `<@${i.user.id}> • ${cat.name} • <#${channel.id}>`, userId: i.user.id, overrideChannel: cfg.logChannel });
    return i.editReply({ embeds: [await bot.embed(guild.id, { description: await bot.tr(guild.id, "ticket.created", { channel: `<#${channel.id}>` }), color: "#22C55E" })] });
  }

  bot.component("tk", "tickets", async (i, [op, arg]) => {
    if (op === "open" && i.isButton()) return startOpen(i, Number(arg));
    if (op === "select" && i.isStringSelectMenu()) return startOpen(i, Number(i.values[0]));
    const cfg = (await bot.mod(i.guildId!, "tickets"))!;
    const t = await bot.db.ticket.findUnique({ where: { channelId: i.channelId! } });
    if (!t) return bot.reply(i, await bot.tr(i.guildId, "ticket.notTicket"), "error");
    const member = i.member as GuildMember;
    const staff = isStaff(member, cfg, t);
    if (op === "claim") {
      if (!staff) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const claimed = t.claimedBy === i.user.id ? null : i.user.id;
      await bot.db.ticket.update({ where: { id: t.id }, data: { claimedBy: claimed, firstResponseAt: t.firstResponseAt ?? new Date() } });
      return bot.reply(i, await bot.tr(i.guildId, claimed ? "ticket.claimed" : "ticket.unclaimed", { user: `<@${i.user.id}>` }), "info", false);
    }
    if (op === "close") {
      if (!staff && t.ownerId !== i.user.id) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      await i.deferReply();
      return closeTicket(i.guild!, t, cfg, i.user.id);
    }
    if (op === "reopen") {
      if (!staff) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      await bot.db.ticket.update({ where: { id: t.id }, data: { status: "open", closedAt: null, closedBy: null, lastActivityAt: new Date() } });
      const ch = i.channel!;
      if (ch.isThread()) await ch.setArchived(false).catch(() => undefined);
      else if (ch.type === ChannelType.GuildText) await ch.permissionOverwrites.edit(t.ownerId, { ViewChannel: true, SendMessages: true });
      return i.update({ components: [], content: await bot.tr(i.guildId, "ticket.reopened") });
    }
    if (op === "delete") {
      if (!staff) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      await i.deferUpdate();
      return i.channel?.delete(`Ticket #${t.number} gelöscht von ${i.user.tag}`).catch(() => undefined);
    }
  });

  bot.modal("tkm", "tickets", async (i, [idx]) => {
    const cfg = (await bot.mod(i.guildId!, "tickets"))!;
    const cat = (cfg.categories as Category[])[Number(idx)];
    if (!cat) return;
    await i.deferReply({ flags: 64 });
    const answers: Record<string, string> = {};
    cat.questions.slice(0, 5).forEach((q, n) => { answers[q] = i.fields.getTextInputValue(`q${n}`); });
    return createTicket(i, cfg, cat, answers);
  });

  async function closeTicket(guild: Guild, t: Ticket, cfg: ModuleConfig, by: string, reason?: string) {
    const ch = guild.channels.cache.get(t.channelId) as TextChannel | ThreadChannel | undefined;
    const transcript = ch ? await buildTranscript(ch as GuildTextBasedChannel, t) : null;
    await bot.db.ticket.update({ where: { id: t.id }, data: { status: "closed", closedAt: new Date(), closedBy: by, transcript } });
    if (transcript && cfg.transcriptChannel) {
      const file = new AttachmentBuilder(Buffer.from(transcript, "utf8"), { name: `ticket-${t.number}.txt` });
      await bot.send(guild, cfg.transcriptChannel, { embeds: [await bot.embed(guild.id, { title: `Transcript Ticket #${t.number}`, description: `Ersteller: <@${t.ownerId}> • Geschlossen von <@${by}>${reason ? `\n${reason}` : ""}` })], files: [file] });
    }
    await guildLog(bot, guild, "tickets", { title: `Ticket #${t.number} geschlossen`, description: `von <@${by}>${reason ? ` – ${reason}` : ""}`, overrideChannel: cfg.logChannel });
    if (ch) {
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId("tk:reopen").setLabel("Wieder öffnen").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId("tk:delete").setLabel("Löschen").setStyle(ButtonStyle.Danger),
      );
      await ch.send({ embeds: [await bot.embed(guild.id, { description: await bot.tr(guild.id, "ticket.closed", { ticket: t.number }) })], components: [row] }).catch(() => undefined);
      if (ch.isThread()) await ch.setArchived(true).catch(() => undefined);
      else if ("permissionOverwrites" in ch) await ch.permissionOverwrites.edit(t.ownerId, { SendMessages: false, ViewChannel: false }).catch(() => undefined);
    }
    if (cfg.ratingsEnabled) {
      const owner = await bot.client.users.fetch(t.ownerId).catch(() => null);
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents([1, 2, 3, 4, 5].map((n) => new ButtonBuilder().setCustomId(`trate:${t.id}:${n}`).setLabel("⭐".repeat(n)).setStyle(ButtonStyle.Secondary)));
      await owner?.send({ embeds: [await bot.embed(guild.id, { title: `${guild.name} – Ticket #${t.number}`, description: await bot.tr(guild.id, "ticket.rate") })], components: [row] }).catch(() => undefined);
    }
  }

  // Bewertung kommt per DM -> route() kennt nur Guild-Interaktionen; daher direkt lauschen
  bot.on("interactionCreate", async (i) => {
    if (!i.isButton() || !i.customId.startsWith("trate:") || i.inGuild()) return;
    const [, id, n] = i.customId.split(":");
    const t = await bot.db.ticket.findFirst({ where: { id, ownerId: i.user.id, rating: null } });
    if (t) await bot.db.ticket.update({ where: { id: t.id }, data: { rating: Number(n) } });
    await i.update({ components: [], content: await bot.tr(t?.guildId ?? null, "ticket.thanks") });
  });

  bot.command(new SlashCommandBuilder().setName("ticket").setDescription("Ticket-Verwaltung").setDMPermission(false)
    .addSubcommand((s) => s.setName("add").setDescription("Nutzer hinzufügen").addUserOption((o) => o.setName("user").setDescription("Nutzer").setRequired(true)))
    .addSubcommand((s) => s.setName("remove").setDescription("Nutzer entfernen").addUserOption((o) => o.setName("user").setDescription("Nutzer").setRequired(true)))
    .addSubcommand((s) => s.setName("close").setDescription("Ticket schließen").addStringOption((o) => o.setName("reason").setDescription("Grund").setMaxLength(300)))
    .addSubcommand((s) => s.setName("priority").setDescription("Priorität setzen").addStringOption((o) => o.setName("level").setDescription("Priorität").setRequired(true).addChoices({ name: "Niedrig", value: "low" }, { name: "Normal", value: "normal" }, { name: "Hoch", value: "high" }, { name: "Dringend", value: "urgent" })))
    .addSubcommand((s) => s.setName("note").setDescription("Interne Notiz").addStringOption((o) => o.setName("text").setDescription("Notiz").setRequired(true).setMaxLength(500)))
    .addSubcommand((s) => s.setName("rename").setDescription("Umbenennen").addStringOption((o) => o.setName("name").setDescription("Name").setRequired(true).setMaxLength(90)))
    .addSubcommand((s) => s.setName("transfer").setDescription("An Teammitglied weiterleiten").addUserOption((o) => o.setName("user").setDescription("Teammitglied").setRequired(true)))
    .addSubcommand((s) => s.setName("blacklist").setDescription("Nutzer für Tickets sperren/entsperren").addUserOption((o) => o.setName("user").setDescription("Nutzer").setRequired(true)).addStringOption((o) => o.setName("reason").setDescription("Grund (leer = entsperren)").setMaxLength(300)))
    .toJSON(), "tickets",
    async (i) => {
      const cfg = (await bot.mod(i.guildId!, "tickets"))!;
      const sub = i.options.getSubcommand();
      const member = i.member as GuildMember;
      if (sub === "blacklist") {
        if (!isStaff(member, cfg)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
        const user = i.options.getUser("user", true);
        const reason = i.options.getString("reason");
        if (reason) await bot.db.ticketBlacklist.upsert({ where: { guildId_userId: { guildId: i.guildId!, userId: user.id } }, create: { guildId: i.guildId!, userId: user.id, reason, createdBy: i.user.id }, update: { reason } });
        else await bot.db.ticketBlacklist.deleteMany({ where: { guildId: i.guildId!, userId: user.id } });
        return bot.reply(i, reason ? `🚫 ${user.tag} gesperrt.` : `✅ ${user.tag} entsperrt.`, "ok");
      }
      const t = await bot.db.ticket.findUnique({ where: { channelId: i.channelId } });
      if (!t) return bot.reply(i, await bot.tr(i.guildId, "ticket.notTicket"), "error");
      const staff = isStaff(member, cfg, t);
      if (!staff && !(sub === "close" && t.ownerId === i.user.id)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
      const ch = i.channel!;
      switch (sub) {
        case "add": case "remove": {
          const user = i.options.getUser("user", true);
          if (ch.isThread()) { if (sub === "add") await ch.members.add(user.id); else await ch.members.remove(user.id); }
          else if (ch.type === ChannelType.GuildText) await ch.permissionOverwrites.edit(user.id, sub === "add" ? { ViewChannel: true, SendMessages: true, ReadMessageHistory: true } : { ViewChannel: false });
          return bot.reply(i, await bot.tr(i.guildId, sub === "add" ? "ticket.added" : "ticket.removed", { user: `<@${user.id}>` }), "ok", false);
        }
        case "close": await i.deferReply(); return closeTicket(i.guild!, t, cfg, i.user.id, i.options.getString("reason") ?? undefined);
        case "priority": {
          const p = i.options.getString("level", true);
          await bot.db.ticket.update({ where: { id: t.id }, data: { priority: p } });
          if (!ch.isThread() && ch.type === ChannelType.GuildText) await ch.setName(`${p === "urgent" ? "🔴" : p === "high" ? "🟠" : ""}ticket-${String(t.number).padStart(4, "0")}`).catch(() => undefined);
          return bot.reply(i, await bot.tr(i.guildId, "ticket.priority", { priority: p }), "ok", false);
        }
        case "note":
          await bot.db.ticket.update({ where: { id: t.id }, data: { notes: { push: `${i.user.tag}: ${i.options.getString("text", true)}` } } });
          return bot.reply(i, "📝 Notiz gespeichert (nur im Dashboard sichtbar).", "ok");
        case "rename":
          if ("setName" in ch) await ch.setName(i.options.getString("name", true));
          return bot.reply(i, "✅", "ok");
        case "transfer": {
          const user = i.options.getUser("user", true);
          await bot.db.ticket.update({ where: { id: t.id }, data: { claimedBy: user.id } });
          if (ch.type === ChannelType.GuildText) await ch.permissionOverwrites.edit(user.id, { ViewChannel: true, SendMessages: true });
          return bot.reply(i, await bot.tr(i.guildId, "ticket.claimed", { user: `<@${user.id}>` }), "info", false);
        }
      }
    });

  // Erste Antwort + Aktivität
  bot.on("messageCreate", async (m) => {
    if (!m.inGuild() || m.author.bot) return;
    const k = m.channelId;
    const now = Date.now();
    if (now - (lastActivity.get(k) ?? 0) < 60_000) return;
    const t = await bot.db.ticket.findUnique({ where: { channelId: k } });
    lastActivity.set(k, now);
    if (!t || t.status !== "open") { if (lastActivity.size > 10_000) lastActivity.clear(); return; }
    await bot.db.ticket.update({ where: { id: t.id }, data: { lastActivityAt: new Date(), ...(t.firstResponseAt || m.author.id === t.ownerId ? {} : { firstResponseAt: new Date() }) } });
  });

  bot.every(10 * 60_000, "ticket-autoclose", async () => {
    const open = await bot.db.ticket.findMany({ where: { status: "open" }, take: 500 });
    for (const t of open) {
      const guild = bot.client.guilds.cache.get(t.guildId);
      if (!guild) continue;
      const cfg = await bot.mod(guild.id, "tickets");
      if (!cfg || cfg.autoCloseHours <= 0) continue;
      if (Date.now() - t.lastActivityAt.getTime() > cfg.autoCloseHours * 3600_000) await closeTicket(guild, t, cfg, bot.client.user!.id, await bot.tr(guild.id, "ticket.autoclose"));
    }
  });
}
