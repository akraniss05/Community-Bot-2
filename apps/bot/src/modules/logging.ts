import { AuditLogEvent, type Guild } from "discord.js";
import type { Bot } from "../core/bot";
import { guildLog } from "../core/guildlog";

const u = (id?: string | null) => (id ? `<@${id}>` : "—");

async function executor(guild: Guild, type: AuditLogEvent, targetId?: string) {
  const logs = await guild.fetchAuditLogs({ type, limit: 3 }).catch(() => null);
  const e = logs?.entries.find((x) => Date.now() - x.createdTimestamp < 10_000 && (!targetId || x.targetId === targetId));
  return e?.executorId ?? null;
}

/** Discord-Ereignisse -> Log-Kanäle. Speichert keine Nachrichteninhalte dauerhaft außer kurzer Zusammenfassung. */
export function setupLogging(bot: Bot) {
  const active = async (g: Guild) => !!(await bot.mod(g.id, "logging"));

  bot.on("messageDelete", async (m) => {
    if (!m.guild || !(await active(m.guild))) return;
    if (m.author?.bot) return;
    await guildLog(bot, m.guild, "messageDelete", {
      title: "Nachricht gelöscht", userId: m.author?.id, channelId: m.channelId,
      fields: [{ name: "Autor", value: u(m.author?.id), inline: true }, { name: "Kanal", value: `<#${m.channelId}>`, inline: true },
        { name: "Inhalt", value: m.content?.slice(0, 1000) || (m.partial ? "(nicht im Cache)" : "—") },
        ...(m.attachments?.size ? [{ name: "Anhänge", value: m.attachments.map((a) => a.name).join(", ").slice(0, 1000) }] : [])],
    });
  });
  bot.on("messageUpdate", async (o, n) => {
    if (!n.guild || n.author?.bot || !(await active(n.guild))) return;
    if (o.content === n.content) return;
    await guildLog(bot, n.guild, "messageUpdate", {
      title: "Nachricht bearbeitet", userId: n.author?.id, channelId: n.channelId,
      description: n.url,
      fields: [{ name: "Autor", value: u(n.author?.id), inline: true }, { name: "Vorher", value: o.content?.slice(0, 1000) || "(unbekannt)" }, { name: "Nachher", value: n.content?.slice(0, 1000) || "—" }],
    });
  });
  bot.on("messageDeleteBulk", async (msgs, ch) => {
    if (!(await active(ch.guild))) return;
    await guildLog(bot, ch.guild, "messageBulkDelete", { title: "Massenlöschung", description: `${msgs.size} Nachrichten in <#${ch.id}>`, channelId: ch.id });
  });

  bot.on("guildMemberAdd", async (m) => {
    if (!(await active(m.guild))) return;
    await guildLog(bot, m.guild, "memberJoin", { title: "Mitglied beigetreten", userId: m.id, thumbnail: m.user.displayAvatarURL(), fields: [{ name: "Mitglied", value: `${u(m.id)} (${m.user.tag})` }, { name: "Account erstellt", value: `<t:${Math.floor(m.user.createdTimestamp / 1000)}:R>`, inline: true }, { name: "Mitglieder", value: String(m.guild.memberCount), inline: true }] });
  });
  bot.on("guildMemberRemove", async (m) => {
    if (!(await active(m.guild))) return;
    await guildLog(bot, m.guild, "memberLeave", { title: "Mitglied ausgetreten", userId: m.id, thumbnail: m.user?.displayAvatarURL(), fields: [{ name: "Mitglied", value: `${u(m.id)} (${m.user?.tag ?? "?"})` }, { name: "Rollen", value: m.roles?.cache.filter((r) => r.id !== m.guild.id).map((r) => r.name).join(", ").slice(0, 1000) || "—" }] });
  });
  bot.on("guildMemberUpdate", async (o, n) => {
    if (!(await active(n.guild))) return;
    if (o.nickname !== n.nickname) await guildLog(bot, n.guild, "memberNick", { title: "Nickname geändert", userId: n.id, fields: [{ name: "Mitglied", value: u(n.id) }, { name: "Vorher", value: o.nickname ?? "—", inline: true }, { name: "Nachher", value: n.nickname ?? "—", inline: true }] });
    const added = n.roles.cache.filter((r) => !o.roles.cache.has(r.id));
    const removed = o.roles.cache.filter((r) => !n.roles.cache.has(r.id));
    if ((added.size || removed.size) && !o.partial) {
      const by = await executor(n.guild, AuditLogEvent.MemberRoleUpdate, n.id);
      await guildLog(bot, n.guild, "memberRoles", { title: "Rollen geändert", userId: n.id, fields: [{ name: "Mitglied", value: u(n.id), inline: true }, { name: "Von", value: u(by), inline: true }, ...(added.size ? [{ name: "Hinzugefügt", value: added.map((r) => `<@&${r.id}>`).join(" ") }] : []), ...(removed.size ? [{ name: "Entfernt", value: removed.map((r) => `<@&${r.id}>`).join(" ") }] : [])] });
    }
    if (!o.communicationDisabledUntil && n.communicationDisabledUntil) await guildLog(bot, n.guild, "memberTimeout", { title: "Timeout", userId: n.id, description: `${u(n.id)} bis <t:${Math.floor(n.communicationDisabledUntil.getTime() / 1000)}:f>` });
    if (!o.premiumSince && n.premiumSince) await guildLog(bot, n.guild, "memberBoost", { title: "Server-Boost", userId: n.id, description: `${u(n.id)} hat den Server geboostet` });
  });
  bot.on("guildBanAdd", async (b) => { if (await active(b.guild)) await guildLog(bot, b.guild, "memberBan", { title: "Gebannt", userId: b.user.id, description: `${u(b.user.id)} (${b.user.tag}) von ${u(await executor(b.guild, AuditLogEvent.MemberBanAdd, b.user.id))}` }); });
  bot.on("guildBanRemove", async (b) => { if (await active(b.guild)) await guildLog(bot, b.guild, "memberUnban", { title: "Entbannt", userId: b.user.id, description: `${u(b.user.id)} (${b.user.tag})` }); });

  bot.on("channelCreate", async (c) => { if (await active(c.guild)) await guildLog(bot, c.guild, "channelCreate", { title: "Kanal erstellt", channelId: c.id, description: `<#${c.id}> (${c.name}) von ${u(await executor(c.guild, AuditLogEvent.ChannelCreate, c.id))}` }); });
  bot.on("channelDelete", async (c) => { if ("guild" in c && (await active(c.guild))) await guildLog(bot, c.guild, "channelDelete", { title: "Kanal gelöscht", channelId: c.id, description: `#${c.name} von ${u(await executor(c.guild, AuditLogEvent.ChannelDelete, c.id))}` }); });
  bot.on("channelUpdate", async (o, n) => {
    if (!("guild" in n) || !(await active(n.guild))) return;
    const changes: string[] = [];
    if ("name" in o && o.name !== n.name) changes.push(`Name: ${o.name} → ${n.name}`);
    if ("parentId" in o && o.parentId !== n.parentId) changes.push("Kategorie geändert");
    if ("permissionOverwrites" in o && "permissionOverwrites" in n && o.permissionOverwrites.cache.size !== n.permissionOverwrites.cache.size) changes.push("Berechtigungen geändert");
    else if ("permissionOverwrites" in o && "permissionOverwrites" in n && o.permissionOverwrites.cache.some((po) => { const x = n.permissionOverwrites.cache.get(po.id); return !x || x.allow.bitfield !== po.allow.bitfield || x.deny.bitfield !== po.deny.bitfield; })) changes.push("Berechtigungen geändert");
    if ("topic" in o && "topic" in n && o.topic !== n.topic) changes.push("Thema geändert");
    if (changes.length) await guildLog(bot, n.guild, "channelUpdate", { title: "Kanal bearbeitet", channelId: n.id, description: `<#${n.id}>\n${changes.join("\n")}` });
  });
  bot.on("roleCreate", async (r) => { if (await active(r.guild)) await guildLog(bot, r.guild, "roleCreate", { title: "Rolle erstellt", description: `<@&${r.id}> (${r.name})` }); });
  bot.on("roleDelete", async (r) => { if (await active(r.guild)) await guildLog(bot, r.guild, "roleDelete", { title: "Rolle gelöscht", description: `${r.name} von ${u(await executor(r.guild, AuditLogEvent.RoleDelete, r.id))}` }); });
  bot.on("roleUpdate", async (o, n) => {
    if (!(await active(n.guild))) return;
    const c: string[] = [];
    if (o.name !== n.name) c.push(`Name: ${o.name} → ${n.name}`);
    if (o.permissions.bitfield !== n.permissions.bitfield) c.push("Berechtigungen geändert");
    if (o.color !== n.color) c.push("Farbe geändert");
    if (c.length) await guildLog(bot, n.guild, "roleUpdate", { title: "Rolle bearbeitet", description: `<@&${n.id}>\n${c.join("\n")}` });
  });
  bot.on("guildUpdate", async (o, n) => {
    if (!(await active(n))) return;
    const c: string[] = [];
    if (o.name !== n.name) c.push(`Name: ${o.name} → ${n.name}`);
    if (o.icon !== n.icon) c.push("Icon geändert");
    if (o.verificationLevel !== n.verificationLevel) c.push("Verifizierungsstufe geändert");
    if (o.vanityURLCode !== n.vanityURLCode) c.push("Vanity-URL geändert");
    if (c.length) await guildLog(bot, n, "guildUpdate", { title: "Server geändert", description: c.join("\n") });
  });
  bot.on("webhooksUpdate", async (ch) => { if (await active(ch.guild)) await guildLog(bot, ch.guild, "webhookUpdate", { title: "Webhooks geändert", channelId: ch.id, description: `<#${ch.id}>` }); });
  bot.on("emojiCreate", async (e) => { if (await active(e.guild)) await guildLog(bot, e.guild, "emojiUpdate", { title: "Emoji erstellt", description: `${e} :${e.name}:` }); });
  bot.on("emojiDelete", async (e) => { if (await active(e.guild)) await guildLog(bot, e.guild, "emojiUpdate", { title: "Emoji gelöscht", description: `:${e.name}:` }); });
  bot.on("stickerCreate", async (s) => { if (s.guild && (await active(s.guild))) await guildLog(bot, s.guild, "emojiUpdate", { title: "Sticker erstellt", description: s.name }); });
  bot.on("stickerDelete", async (s) => { if (s.guild && (await active(s.guild))) await guildLog(bot, s.guild, "emojiUpdate", { title: "Sticker gelöscht", description: s.name }); });
  bot.on("threadCreate", async (t) => { if (await active(t.guild)) await guildLog(bot, t.guild, "threadUpdate", { title: "Thread erstellt", channelId: t.parentId, description: `<#${t.id}> von ${u(t.ownerId)}` }); });
  bot.on("threadDelete", async (t) => { if (await active(t.guild)) await guildLog(bot, t.guild, "threadUpdate", { title: "Thread gelöscht", channelId: t.parentId, description: t.name }); });

  bot.on("voiceStateUpdate", async (o, n) => {
    const g = n.guild;
    if (!(await active(g)) || n.member?.user.bot) return;
    const id = n.id;
    if (!o.channelId && n.channelId) await guildLog(bot, g, "voiceJoin", { title: "Voice beigetreten", userId: id, channelId: n.channelId, description: `${u(id)} → <#${n.channelId}>` });
    else if (o.channelId && !n.channelId) await guildLog(bot, g, "voiceLeave", { title: "Voice verlassen", userId: id, channelId: o.channelId, description: `${u(id)} ← <#${o.channelId}>` });
    else if (o.channelId !== n.channelId) await guildLog(bot, g, "voiceMove", { title: "Voice gewechselt", userId: id, channelId: n.channelId, description: `${u(id)}: <#${o.channelId}> → <#${n.channelId}>` });
    else {
      const c: string[] = [];
      if (o.serverMute !== n.serverMute) c.push(n.serverMute ? "Server-stumm" : "Server-Stumm aufgehoben");
      if (o.serverDeaf !== n.serverDeaf) c.push(n.serverDeaf ? "Server-taub" : "Server-Taub aufgehoben");
      if (o.selfMute !== n.selfMute) c.push(n.selfMute ? "stumm" : "nicht mehr stumm");
      if (o.selfDeaf !== n.selfDeaf) c.push(n.selfDeaf ? "taub" : "nicht mehr taub");
      if (o.streaming !== n.streaming) c.push(n.streaming ? "Stream gestartet" : "Stream beendet");
      if (c.length) await guildLog(bot, g, "voiceState", { title: "Voice-Status", userId: id, channelId: n.channelId, description: `${u(id)} in <#${n.channelId}>: ${c.join(", ")}` });
    }
  });

  bot.on("interactionCreate", async (i) => {
    if (!i.isChatInputCommand() || !i.inGuild() || !i.guild) return;
    if (!(await active(i.guild))) return;
    await guildLog(bot, i.guild, "commands", { title: "Befehl", userId: i.user.id, channelId: i.channelId, description: `${u(i.user.id)}: \`/${i.commandName}${i.options.getSubcommand(false) ? " " + i.options.getSubcommand(false) : ""}\` in <#${i.channelId}>` });
  });

  // Aufbewahrungsfrist der Dashboard-Logs
  bot.every(6 * 3600_000, "log-retention", async () => {
    for (const g of bot.client.guilds.cache.values()) {
      const cfg = await bot.mod(g.id, "logging");
      const days = (cfg?.retentionDays as number | undefined) ?? 30;
      await bot.db.logEntry.deleteMany({ where: { guildId: g.id, createdAt: { lt: new Date(Date.now() - days * 86_400_000) } } });
    }
  });
}
