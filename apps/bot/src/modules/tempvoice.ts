import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ModalBuilder, OverwriteType, PermissionFlagsBits, TextInputBuilder,
  TextInputStyle, UserSelectMenuBuilder, type GuildMember, type VoiceChannel, type VoiceState,
} from "discord.js";
import { renderTemplate } from "@liverylab/shared";
import type { Bot } from "../core/bot";
import { log } from "../core/logger";
import { memberVars } from "./welcome";

const cooldown = new Map<string, number>();
const deleteTimers = new Map<string, NodeJS.Timeout>();

function panel() {
  const b = (id: string, label: string, emoji: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(`tv:${id}`).setLabel(label).setEmoji(emoji).setStyle(style);
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(b("lock", "Sperren", "🔒"), b("unlock", "Entsperren", "🔓"), b("hide", "Verstecken", "🙈"), b("show", "Zeigen", "👁️"), b("rename", "Name", "✏️")),
    new ActionRowBuilder<ButtonBuilder>().addComponents(b("limit", "Limit", "👥"), b("claim", "Übernehmen", "👑"), b("close", "Schließen", "🗑️", ButtonStyle.Danger)),
    new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder().setCustomId("tvu:permit").setPlaceholder("Nutzer erlauben / einladen").setMaxValues(5)),
    new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder().setCustomId("tvu:reject").setPlaceholder("Nutzer entfernen & blockieren").setMaxValues(5)),
    new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(new UserSelectMenuBuilder().setCustomId("tvu:transfer").setPlaceholder("Eigentum übertragen").setMaxValues(1)),
  ];
}

export function setupTempVoice(bot: Bot) {
  async function scheduleDelete(ch: VoiceChannel, delaySec: number) {
    if (deleteTimers.has(ch.id)) return;
    deleteTimers.set(ch.id, setTimeout(async () => {
      deleteTimers.delete(ch.id);
      const fresh = ch.guild.channels.cache.get(ch.id) as VoiceChannel | undefined;
      if (fresh && fresh.members.size === 0) {
        await fresh.delete("TempVoice: leer").catch((e) => log.warn("TempVoice löschen", e));
        await bot.db.tempVoiceChannel.delete({ where: { channelId: ch.id } }).catch(() => undefined);
      }
    }, delaySec * 1000));
  }

  async function create(state: VoiceState) {
    const member = state.member!;
    const cfg = await bot.mod(state.guild.id, "tempvoice");
    if (!cfg) return;
    const creator = (cfg.creators as { channel: string | null; category: string | null; nameTemplate: string; userLimit: number; bitrateKbps: number }[]).find((c) => c.channel === state.channelId);
    if (!creator) return;
    if ((cfg.allowedRoles as string[]).length && !member.roles.cache.some((r) => (cfg.allowedRoles as string[]).includes(r.id))) return;
    const key = `${state.guild.id}:${member.id}`;
    const last = cooldown.get(key) ?? 0;
    if (Date.now() - last < cfg.cooldownSeconds * 1000) { await member.voice.disconnect("TempVoice Cooldown").catch(() => undefined); return; }
    const existing = await bot.db.tempVoiceChannel.findFirst({ where: { guildId: state.guild.id, ownerId: member.id } });
    if (existing && state.guild.channels.cache.has(existing.channelId)) { await member.voice.setChannel(existing.channelId).catch(() => undefined); return; }
    const count = await bot.db.tempVoiceChannel.count({ where: { guildId: state.guild.id } });
    if (count >= cfg.maxChannels) { await member.voice.disconnect("TempVoice Limit").catch(() => undefined); return; }
    cooldown.set(key, Date.now());
    const maxBitrate = (state.guild.maximumBitrate ?? 96000);
    const ch = await state.guild.channels.create({
      name: renderTemplate(creator.nameTemplate, memberVars(member)).slice(0, 100),
      type: ChannelType.GuildVoice,
      parent: creator.category ?? state.channel?.parentId ?? undefined,
      userLimit: Math.min(creator.userLimit, cfg.maxUserLimit),
      bitrate: Math.min(creator.bitrateKbps * 1000, maxBitrate),
      permissionOverwrites: [{ id: member.id, type: OverwriteType.Member, allow: [PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.MoveMembers, PermissionFlagsBits.ViewChannel] }],
      reason: `TempVoice für ${member.user.tag}`,
    });
    await bot.db.tempVoiceChannel.create({ data: { channelId: ch.id, guildId: state.guild.id, ownerId: member.id, creatorId: creator.channel! } });
    await member.voice.setChannel(ch).catch(async () => { await ch.delete().catch(() => undefined); await bot.db.tempVoiceChannel.delete({ where: { channelId: ch.id } }).catch(() => undefined); });
    if (cfg.sendPanel) {
      const e = await bot.embed(state.guild.id, { title: `🔊 ${ch.name}`, description: `${await bot.tr(state.guild.id, "tv.panel")}\nEigentümer: <@${member.id}>` });
      await ch.send({ embeds: [e], components: panel() }).catch(() => undefined);
    }
  }

  bot.on("voiceStateUpdate", async (o, n) => {
    if (n.member?.user.bot) return;
    const cfg = await bot.mod(n.guild.id, "tempvoice");
    if (!cfg) return;
    if (n.channelId && o.channelId !== n.channelId) {
      if (deleteTimers.has(n.channelId)) { clearTimeout(deleteTimers.get(n.channelId)); deleteTimers.delete(n.channelId); }
      await create(n);
    }
    if (o.channelId && o.channelId !== n.channelId) {
      const tv = await bot.db.tempVoiceChannel.findUnique({ where: { channelId: o.channelId } });
      if (!tv) return;
      const ch = o.channel as VoiceChannel | null;
      if (!ch) { await bot.db.tempVoiceChannel.delete({ where: { channelId: o.channelId } }).catch(() => undefined); return; }
      if (ch.members.size === 0) await scheduleDelete(ch, cfg.deleteDelaySeconds);
      else if (tv.ownerId === o.id && cfg.autoTransfer) {
        const next = ch.members.first()!;
        await bot.db.tempVoiceChannel.update({ where: { channelId: ch.id }, data: { ownerId: next.id } });
        await ch.permissionOverwrites.edit(next.id, { Connect: true, Speak: true, MoveMembers: true, ViewChannel: true }).catch(() => undefined);
        await ch.send({ content: await bot.tr(n.guild.id, "tv.transferred", { user: `<@${next.id}>` }), allowedMentions: { users: [] } }).catch(() => undefined);
      }
    }
  });

  /** Nach Neustart: leere/verwaiste Kanäle aufräumen. */
  bot.client.once("clientReady", async () => {
    const all = await bot.db.tempVoiceChannel.findMany();
    for (const tv of all) {
      const guild = bot.client.guilds.cache.get(tv.guildId);
      const ch = guild?.channels.cache.get(tv.channelId) as VoiceChannel | undefined;
      if (!ch) { await bot.db.tempVoiceChannel.delete({ where: { channelId: tv.channelId } }).catch(() => undefined); continue; }
      if (ch.members.size === 0) await scheduleDelete(ch, 5);
    }
  });

  async function ownerCheck(i: import("discord.js").ButtonInteraction | import("discord.js").AnySelectMenuInteraction | import("discord.js").ModalSubmitInteraction, allowClaim = false) {
    const member = i.member as GuildMember;
    const chId = member.voice.channelId;
    const tv = chId ? await bot.db.tempVoiceChannel.findUnique({ where: { channelId: chId } }) : null;
    if (!tv) { await bot.reply(i, await bot.tr(i.guildId, "tv.notInChannel"), "error"); return null; }
    if (!allowClaim && tv.ownerId !== member.id) { await bot.reply(i, await bot.tr(i.guildId, "tv.notOwner"), "error"); return null; }
    return { tv, ch: i.guild!.channels.cache.get(tv.channelId) as VoiceChannel, member };
  }

  bot.component("tv", "tempvoice", async (i, [op]) => {
    if (!i.isButton()) return;
    if (op === "rename" || op === "limit") {
      const ok = await ownerCheck(i);
      if (!ok) return;
      const input = new TextInputBuilder().setCustomId("v").setStyle(TextInputStyle.Short).setRequired(true)
        .setLabel(op === "rename" ? "Neuer Name" : "Limit (0 = offen)").setMaxLength(op === "rename" ? 100 : 2);
      return i.showModal(new ModalBuilder().setCustomId(`tvm:${op}`).setTitle("TempVoice").addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input)));
    }
    const ok = await ownerCheck(i, op === "claim");
    if (!ok) return;
    const { ch, tv, member } = ok;
    const ev = i.guild!.roles.everyone;
    switch (op) {
      case "lock": await ch.permissionOverwrites.edit(ev, { Connect: false }); return bot.reply(i, await bot.tr(i.guildId, "tv.locked"), "ok");
      case "unlock": await ch.permissionOverwrites.edit(ev, { Connect: null }); return bot.reply(i, await bot.tr(i.guildId, "tv.unlocked"), "ok");
      case "hide": await ch.permissionOverwrites.edit(ev, { ViewChannel: false }); return bot.reply(i, await bot.tr(i.guildId, "tv.hidden"), "ok");
      case "show": await ch.permissionOverwrites.edit(ev, { ViewChannel: null }); return bot.reply(i, await bot.tr(i.guildId, "tv.visible"), "ok");
      case "claim":
        if (ch.members.has(tv.ownerId)) return bot.reply(i, await bot.tr(i.guildId, "tv.ownerPresent"), "error");
        await bot.db.tempVoiceChannel.update({ where: { channelId: ch.id }, data: { ownerId: member.id } });
        await ch.permissionOverwrites.edit(member.id, { Connect: true, Speak: true, MoveMembers: true, ViewChannel: true });
        return bot.reply(i, await bot.tr(i.guildId, "tv.claimed"), "ok");
      case "close":
        await i.deferUpdate();
        await bot.db.tempVoiceChannel.delete({ where: { channelId: ch.id } }).catch(() => undefined);
        return ch.delete(`TempVoice geschlossen von ${member.user.tag}`);
    }
  });

  bot.modal("tvm", "tempvoice", async (i, [op]) => {
    const ok = await ownerCheck(i);
    if (!ok) return;
    const v = i.fields.getTextInputValue("v").trim();
    const cfg = (await bot.mod(i.guildId!, "tempvoice"))!;
    if (op === "rename") { await ok.ch.setName(v.slice(0, 100)); return bot.reply(i, await bot.tr(i.guildId, "tv.renamed"), "ok"); }
    const n = Math.max(0, Math.min(Number.parseInt(v, 10) || 0, cfg.maxUserLimit));
    await ok.ch.setUserLimit(n);
    return bot.reply(i, await bot.tr(i.guildId, "tv.limit"), "ok");
  });

  bot.component("tvu", "tempvoice", async (i, [op]) => {
    if (!i.isUserSelectMenu()) return;
    const ok = await ownerCheck(i);
    if (!ok) return;
    const ids = i.values.filter((id) => id !== i.user.id);
    for (const id of ids) {
      if (op === "permit") await ok.ch.permissionOverwrites.edit(id, { Connect: true, ViewChannel: true });
      if (op === "reject") {
        await ok.ch.permissionOverwrites.edit(id, { Connect: false });
        const m = ok.ch.members.get(id);
        if (m) await m.voice.disconnect("TempVoice: blockiert").catch(() => undefined);
      }
      if (op === "transfer") {
        if (!ok.ch.members.has(id)) continue;
        await bot.db.tempVoiceChannel.update({ where: { channelId: ok.ch.id }, data: { ownerId: id } });
        await ok.ch.permissionOverwrites.edit(id, { Connect: true, Speak: true, MoveMembers: true, ViewChannel: true });
      }
    }
    const key = op === "permit" ? "tv.permit" : op === "reject" ? "tv.reject" : "tv.transferred";
    return bot.reply(i, await bot.tr(i.guildId, key, { user: ids.map((x) => `<@${x}>`).join(", ") || "—" }), "ok");
  });
}
