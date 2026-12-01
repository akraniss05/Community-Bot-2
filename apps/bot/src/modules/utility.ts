import { PermissionFlagsBits, SlashCommandBuilder, type GuildMember } from "discord.js";
import { BRAND_NAME } from "@liverylab/shared";
import type { Bot } from "../core/bot";

const ts = (d: Date | number | null | undefined) => (d ? `<t:${Math.floor(new Date(d).getTime() / 1000)}:R>` : "—");

export function setupUtility(bot: Bot) {
  bot.command(new SlashCommandBuilder().setName("userinfo").setDescription("Infos zu einem Mitglied").setDMPermission(false)
    .addUserOption((o) => o.setName("user").setDescription("Mitglied")).toJSON(), null,
    async (i) => {
      const user = i.options.getUser("user") ?? i.user;
      const member = await i.guild!.members.fetch(user.id).catch(() => null);
      const isMod = (i.member as GuildMember).permissions.has(PermissionFlagsBits.ModerateMembers);
      const e = await bot.embed(i.guildId, { title: user.tag });
      e.setThumbnail(user.displayAvatarURL()).addFields(
        { name: "ID", value: user.id, inline: true },
        { name: "Account erstellt", value: ts(user.createdAt), inline: true },
        { name: "Beigetreten", value: ts(member?.joinedAt), inline: true },
      );
      if (member) e.addFields({ name: `Rollen (${member.roles.cache.size - 1})`, value: member.roles.cache.filter((r) => r.id !== i.guildId).sort((a, b) => b.position - a.position).map((r) => `<@&${r.id}>`).slice(0, 20).join(" ") || "—" });
      if (isMod) {
        const [cases, xp] = await Promise.all([
          bot.db.modCase.count({ where: { guildId: i.guildId!, userId: user.id } }),
          bot.db.memberXp.findUnique({ where: { guildId_userId: { guildId: i.guildId!, userId: user.id } } }),
        ]);
        e.addFields({ name: "Moderationsfälle", value: String(cases), inline: true }, { name: "XP", value: String(xp?.xp ?? 0), inline: true });
      }
      return i.reply({ embeds: [e], flags: 64 });
    });

  bot.command(new SlashCommandBuilder().setName("serverinfo").setDescription("Infos zum Server").setDMPermission(false).toJSON(), null, async (i) => {
    const g = i.guild!;
    const e = await bot.embed(i.guildId, { title: g.name });
    if (g.iconURL()) e.setThumbnail(g.iconURL()!);
    e.addFields(
      { name: "Mitglieder", value: String(g.memberCount), inline: true },
      { name: "Kanäle", value: String(g.channels.cache.size), inline: true },
      { name: "Rollen", value: String(g.roles.cache.size), inline: true },
      { name: "Boosts", value: `${g.premiumSubscriptionCount ?? 0} (Stufe ${g.premiumTier})`, inline: true },
      { name: "Eigentümer", value: `<@${g.ownerId}>`, inline: true },
      { name: "Erstellt", value: ts(g.createdAt), inline: true },
    );
    return i.reply({ embeds: [e], flags: 64 });
  });

  bot.command(new SlashCommandBuilder().setName("report").setDescription("Mitglied an das Team melden").setDMPermission(false)
    .addUserOption((o) => o.setName("user").setDescription("Mitglied").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Was ist passiert?").setRequired(true).setMaxLength(1000))
    .addAttachmentOption((o) => o.setName("evidence").setDescription("Beweis (optional)")).toJSON(), "moderation",
    async (i) => {
      const cfg = (await bot.mod(i.guildId!, "moderation"))!;
      if (!cfg.reportChannel) return bot.reply(i, await bot.tr(i.guildId, "mod.reportOff"), "error");
      const user = i.options.getUser("user", true);
      const att = i.options.getAttachment("evidence");
      const e = await bot.embed(i.guildId, { title: "Neue Meldung", description: i.options.getString("reason", true), color: "#F59E0B" });
      e.addFields({ name: "Gemeldet", value: `<@${user.id}> (${user.tag})`, inline: true }, { name: "Von", value: `<@${i.user.id}>`, inline: true }, { name: "Kanal", value: `<#${i.channelId}>`, inline: true });
      if (att?.contentType?.startsWith("image/")) e.setImage(att.url);
      else if (att) e.addFields({ name: "Anhang", value: att.url });
      await bot.send(i.guild!, cfg.reportChannel, { embeds: [e] });
      return bot.reply(i, await bot.tr(i.guildId, "mod.reportSent"), "ok");
    });

  bot.command(new SlashCommandBuilder().setName("help").setDescription("Hilfe und Dashboard-Link").toJSON(), null, async (i) => {
    const e = await bot.embed(i.guildId, { title: `${BRAND_NAME} – ${await bot.tr(i.guildId, "help.title")}`, description: await bot.tr(i.guildId, "help.body") });
    const enabled = i.guildId ? [...(await bot.config.get(i.guildId)).modules].filter(([, m]) => m.enabled).map(([id]) => id) : [];
    const cmds = [...bot.commands.values()].filter((c) => !c.module || enabled.includes(c.module)).map((c) => `\`/${c.json.name}\``);
    e.addFields({ name: "Befehle", value: cmds.join(" ").slice(0, 1024) }, { name: "Dashboard", value: `${bot.env.PUBLIC_URL}/dashboard` });
    return i.reply({ embeds: [e], flags: 64 });
  });

  bot.command(new SlashCommandBuilder().setName("botstatus").setDescription("Status des Bots").toJSON(), null, async (i) => {
    const e = await bot.embed(i.guildId, { title: "Bot-Status" });
    e.addFields(
      { name: "Ping", value: `${Math.round(bot.client.ws.ping)} ms`, inline: true },
      { name: "Uptime", value: ts(bot.startedAt), inline: true },
      { name: "Server", value: String(bot.client.guilds.cache.size), inline: true },
    );
    return i.reply({ embeds: [e], flags: 64 });
  });
}
