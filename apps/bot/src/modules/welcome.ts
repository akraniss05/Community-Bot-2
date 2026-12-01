import type { GuildMember, PartialGuildMember } from "discord.js";
import { formatDuration, hexToInt, neutralizeMassMentions, renderTemplate, type ModuleConfig, type TemplateVars } from "@liverylab/shared";
import { isSafeHttpsUrlSync } from "@liverylab/security";
import { safeRoles, type Bot } from "../core/bot";

export function memberVars(m: GuildMember | PartialGuildMember): TemplateVars {
  const g = m.guild;
  return {
    user: `<@${m.id}>`, username: m.user?.username ?? "?", displayname: m.displayName ?? m.user?.username ?? "?",
    avatar: m.user?.displayAvatarURL() ?? "", server: g.name, membercount: g.memberCount,
    accountage: m.user ? formatDuration((Date.now() - m.user.createdTimestamp) / 1000) : "?",
    joindate: m.joinedAt ? m.joinedAt.toLocaleDateString("de-DE") : "?", boostcount: g.premiumSubscriptionCount ?? 0, servericon: g.iconURL() ?? "",
  };
}

async function sendTemplated(bot: Bot, m: GuildMember | PartialGuildMember, cfg: ModuleConfig, channel: string | null, text: string, title?: string) {
  const content = neutralizeMassMentions(renderTemplate(text, memberVars(m)));
  if (!cfg.useEmbed) return bot.send(m.guild, channel, { content: `${content}\n-# LiveryLab Community Bot`.slice(0, 2000) });
  const e = await bot.embed(m.guild.id, { title: title ? renderTemplate(title, memberVars(m)) : undefined, description: content, color: hexToInt(cfg.embedColor) });
  if (cfg.showAvatar && m.user) e.setThumbnail(m.user.displayAvatarURL({ size: 256 }));
  if (cfg.bannerUrl && isSafeHttpsUrlSync(cfg.bannerUrl)) e.setImage(cfg.bannerUrl);
  return bot.send(m.guild, channel, { embeds: [e], allowedMentions: { users: [m.id] } });
}

export function setupWelcome(bot: Bot) {
  bot.on("guildMemberAdd", async (member) => {
    bot.stats.inc(member.guild.id, "joins");
    bot.stats.memberCount(member.guild.id, member.guild.memberCount);
    const seen = await bot.db.memberSeen.findUnique({ where: { guildId_userId: { guildId: member.guild.id, userId: member.id } } });
    await bot.db.memberSeen.upsert({
      where: { guildId_userId: { guildId: member.guild.id, userId: member.id } },
      create: { guildId: member.guild.id, userId: member.id }, update: { joins: { increment: 1 } },
    });
    // Autorollen
    const ar = await bot.mod(member.guild.id, "autoroles");
    if (ar) {
      const roles = member.user.bot ? (ar.botRoles as string[]) : ar.requireVerification ? [] : (ar.roles as string[]);
      if (roles.length) {
        if (ar.delaySeconds > 0) {
          await bot.db.tempRole.createMany({ data: roles.map((r) => ({ guildId: member.guild.id, userId: member.id, roleId: r, expiresAt: new Date(Date.now() + ar.delaySeconds * 1000), reason: "add" })) });
        } else await safeRoles(member, roles, [], "Autorollen");
      }
    }
    const cfg = await bot.mod(member.guild.id, "welcome");
    if (!cfg) return;
    if (cfg.welcomeEnabled && !(member.user.bot && cfg.separateBots)) {
      const text = seen && cfg.returningMessage ? cfg.returningMessage : cfg.welcomeMessage;
      await sendTemplated(bot, member, cfg, cfg.welcomeChannel, text, cfg.embedTitle);
    }
    if (cfg.dmEnabled && !member.user.bot) await member.send({ content: renderTemplate(cfg.dmMessage, memberVars(member)).slice(0, 1950) + "\n-# LiveryLab Community Bot" }).catch(() => undefined);
    if (cfg.milestonesEnabled && member.guild.memberCount % cfg.milestoneEvery === 0) {
      await bot.send(member.guild, cfg.milestoneChannel ?? cfg.welcomeChannel, { embeds: [await bot.embed(member.guild.id, { title: "🎉 Meilenstein!", description: `**${member.guild.name}** hat jetzt **${member.guild.memberCount}** Mitglieder! Danke <@${member.id}>!`, color: "#D946EF" })] });
    }
  });

  bot.on("guildMemberRemove", async (member) => {
    bot.stats.inc(member.guild.id, "leaves");
    bot.stats.memberCount(member.guild.id, member.guild.memberCount);
    const cfg = await bot.mod(member.guild.id, "welcome");
    if (cfg?.leaveEnabled && !(member.user?.bot && cfg.separateBots)) await sendTemplated(bot, member, cfg, cfg.leaveChannel, cfg.leaveMessage);
  });

  bot.on("guildMemberUpdate", async (oldM, newM) => {
    if (!oldM.premiumSince && newM.premiumSince) {
      bot.stats.inc(newM.guild.id, "boosts");
      const cfg = await bot.mod(newM.guild.id, "welcome");
      if (cfg?.boostEnabled) await sendTemplated(bot, newM, cfg, cfg.boostChannel, cfg.boostMessage);
    }
  });

  // Verzögerte Autorollen + temporäre Rollen
  bot.every(30_000, "temp-roles", async () => {
    const due = await bot.db.tempRole.findMany({ where: { expiresAt: { lte: new Date() } }, take: 100 });
    for (const t of due) {
      await bot.db.tempRole.delete({ where: { id: t.id } }).catch(() => undefined);
      const guild = bot.client.guilds.cache.get(t.guildId);
      const m = guild ? await guild.members.fetch(t.userId).catch(() => null) : null;
      if (!m) continue;
      if (t.reason === "add") await safeRoles(m, [t.roleId], [], "Verzögerte Autorolle");
      else await safeRoles(m, [], [t.roleId], "Temporäre Rolle abgelaufen");
    }
  });
}
