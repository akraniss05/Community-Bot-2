import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, PermissionFlagsBits, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type GuildMember, type ModalSubmitInteraction,
} from "discord.js";
import { randomInt, type ModuleConfig } from "@liverylab/shared";
import { safeRoles, type Bot } from "../core/bot";
import { guildLog } from "../core/guildlog";

async function grant(bot: Bot, member: GuildMember, cfg: ModuleConfig, by = "Verifizierung") {
  await safeRoles(member, [cfg.verifiedRole], [cfg.unverifiedRole, ...(cfg.removeRoles as string[])], by);
  await bot.db.verificationState.deleteMany({ where: { guildId: member.guild.id, userId: member.id } });
  bot.stats.inc(member.guild.id, "verifications");
  await guildLog(bot, member.guild, "verification", { title: "Verifiziert", description: `<@${member.id}> (${by})`, userId: member.id, overrideChannel: cfg.logChannel });
  // Verzögerte Autorollen nach Verifizierung
  const ar = await bot.mod(member.guild.id, "autoroles");
  if (ar?.requireVerification) await safeRoles(member, ar.roles as string[], [], "Autorollen nach Verifizierung");
}

async function preChecks(bot: Bot, i: ButtonInteraction | ModalSubmitInteraction, cfg: ModuleConfig): Promise<GuildMember | null> {
  const member = i.member as GuildMember;
  if (cfg.verifiedRole && member.roles.cache.has(cfg.verifiedRole)) { await bot.reply(i, await bot.tr(i.guildId, "verify.already")); return null; }
  const ageDays = (Date.now() - member.user.createdTimestamp) / 86_400_000;
  if (cfg.minAccountAgeDays > 0 && ageDays < cfg.minAccountAgeDays) {
    await bot.reply(i, await bot.tr(i.guildId, "verify.tooYoung"), "error");
    await guildLog(bot, i.guild!, "verification", { title: "Verifizierung abgelehnt (Account zu jung)", description: `<@${member.id}>`, userId: member.id, overrideChannel: cfg.logChannel });
    return null;
  }
  const since = (Date.now() - (member.joinedTimestamp ?? Date.now())) / 1000;
  if (cfg.waitSeconds > 0 && since < cfg.waitSeconds) { await bot.reply(i, await bot.tr(i.guildId, "verify.wait", { seconds: Math.ceil(cfg.waitSeconds - since) }), "error"); return null; }
  const st = await bot.db.verificationState.findUnique({ where: { guildId_userId: { guildId: i.guildId!, userId: member.id } } });
  if (st && st.attempts >= cfg.maxAttempts) { await bot.reply(i, await bot.tr(i.guildId, "verify.tooMany"), "error"); return null; }
  return member;
}

async function failAttempt(bot: Bot, i: ModalSubmitInteraction, cfg: ModuleConfig) {
  const st = await bot.db.verificationState.upsert({
    where: { guildId_userId: { guildId: i.guildId!, userId: i.user.id } },
    create: { guildId: i.guildId!, userId: i.user.id, attempts: 1 }, update: { attempts: { increment: 1 } },
  });
  await guildLog(bot, i.guild!, "verification", { title: "Verifizierung fehlgeschlagen", description: `<@${i.user.id}> Versuch ${st.attempts}/${cfg.maxAttempts}`, userId: i.user.id, overrideChannel: cfg.logChannel });
  if (st.attempts >= cfg.maxAttempts && cfg.failAction === "kick") {
    const m = i.member as GuildMember;
    if (m.kickable) await m.kick("Verifizierung: zu viele Fehlversuche").catch(() => undefined);
    return;
  }
  return bot.reply(i, cfg.failMessage, "error");
}

export function setupVerification(bot: Bot) {
  bot.publisher("verification", async (guild, cfg) => {
    if (!cfg.panelChannel) throw new Error("Kein Panel-Kanal gesetzt");
    const e = await bot.embed(guild.id, { title: cfg.panelTitle, description: cfg.panelDescription });
    if (cfg.method === "rules" && cfg.rulesText) e.addFields({ name: "Regeln", value: String(cfg.rulesText).slice(0, 1024) });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId("verify:start").setLabel(cfg.buttonLabel).setStyle(ButtonStyle.Success).setEmoji("✅"));
    const m = await bot.send(guild, cfg.panelChannel, { embeds: [e], components: [row] });
    if (!m) throw new Error("Senden fehlgeschlagen (Rechte?)");
    return m.url;
  });

  bot.component("verify", "verification", async (i) => {
    if (!i.isButton()) return;
    const cfg = (await bot.mod(i.guildId!, "verification"))!;
    const member = await preChecks(bot, i, cfg);
    if (!member) return;
    switch (cfg.method) {
      case "button":
      case "rules":
        await grant(bot, member, cfg);
        return bot.reply(i, cfg.successMessage, "ok");
      case "math": {
        const a = randomInt(2, 20), b = randomInt(2, 20);
        await bot.db.verificationState.upsert({
          where: { guildId_userId: { guildId: i.guildId!, userId: i.user.id } },
          create: { guildId: i.guildId!, userId: i.user.id, answer: String(a + b) }, update: { answer: String(a + b) },
        });
        const label = await bot.tr(i.guildId, "verify.math", { a, b });
        return i.showModal(new ModalBuilder().setCustomId("verifym:math").setTitle(cfg.panelTitle.slice(0, 45))
          .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("answer").setLabel(label.slice(0, 45)).setStyle(TextInputStyle.Short).setMaxLength(5).setRequired(true))));
      }
      case "question":
        return i.showModal(new ModalBuilder().setCustomId("verifym:question").setTitle(cfg.panelTitle.slice(0, 45))
          .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("answer").setLabel(String(cfg.question || "Antwort").slice(0, 45)).setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(true))));
      case "manual": {
        const st = await bot.db.verificationState.findUnique({ where: { guildId_userId: { guildId: i.guildId!, userId: i.user.id } } });
        if (st?.pending) return bot.reply(i, await bot.tr(i.guildId, "verify.pending"));
        await bot.db.verificationState.upsert({ where: { guildId_userId: { guildId: i.guildId!, userId: i.user.id } }, create: { guildId: i.guildId!, userId: i.user.id, pending: true }, update: { pending: true } });
        const e = await bot.embed(i.guildId, { title: "Verifizierungsanfrage", description: `<@${member.id}> (${member.user.tag})` });
        e.addFields({ name: "Account erstellt", value: `<t:${Math.floor(member.user.createdTimestamp / 1000)}:R>`, inline: true }, { name: "Beigetreten", value: `<t:${Math.floor((member.joinedTimestamp ?? Date.now()) / 1000)}:R>`, inline: true }).setThumbnail(member.user.displayAvatarURL());
        const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`verifyr:ok:${member.id}`).setLabel(await bot.tr(i.guildId, "verify.approved")).setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`verifyr:no:${member.id}`).setLabel(await bot.tr(i.guildId, "verify.denied")).setStyle(ButtonStyle.Danger),
        );
        await bot.send(i.guild!, cfg.reviewChannel ?? cfg.logChannel, { embeds: [e], components: [row] });
        return bot.reply(i, await bot.tr(i.guildId, "verify.pending"));
      }
    }
  });

  bot.modal("verifym", "verification", async (i, [kind]) => {
    const cfg = (await bot.mod(i.guildId!, "verification"))!;
    const member = await preChecks(bot, i, cfg);
    if (!member) return;
    const answer = i.fields.getTextInputValue("answer").trim().toLowerCase();
    let ok = false;
    if (kind === "math") {
      const st = await bot.db.verificationState.findUnique({ where: { guildId_userId: { guildId: i.guildId!, userId: i.user.id } } });
      ok = !!st?.answer && st.answer === answer;
    } else ok = !!cfg.answer && String(cfg.answer).trim().toLowerCase() === answer;
    if (!ok) return failAttempt(bot, i, cfg);
    await grant(bot, member, cfg);
    return bot.reply(i, cfg.successMessage, "ok");
  });

  bot.component("verifyr", "verification", async (i, [op, userId]) => {
    if (!i.isButton()) return;
    if (!(i.member as GuildMember).permissions.has(PermissionFlagsBits.ManageRoles)) return bot.reply(i, await bot.tr(i.guildId, "error.noPermission"), "error");
    const cfg = (await bot.mod(i.guildId!, "verification"))!;
    const member = await i.guild!.members.fetch(userId!).catch(() => null);
    if (!member) return i.update({ components: [], content: "Mitglied nicht mehr auf dem Server." });
    if (op === "ok") await grant(bot, member, cfg, `manuell durch ${i.user.tag}`);
    else await bot.db.verificationState.update({ where: { guildId_userId: { guildId: i.guildId!, userId: userId! } }, data: { pending: false } }).catch(() => undefined);
    await member.send(`${i.guild!.name}: ${op === "ok" ? cfg.successMessage : await bot.tr(i.guildId, "verify.denied")}`).catch(() => undefined);
    return i.update({ components: [], content: `${op === "ok" ? "✅" : "❌"} von <@${i.user.id}>` });
  });

  // Nicht-verifiziert-Rolle beim Beitritt
  bot.on("guildMemberAdd", async (member) => {
    if (member.user.bot) return;
    const cfg = await bot.mod(member.guild.id, "verification");
    if (cfg?.unverifiedRole) await safeRoles(member, [cfg.unverifiedRole], [], "Noch nicht verifiziert");
  });
}
