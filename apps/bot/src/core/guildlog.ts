import type { APIEmbedField, Guild } from "discord.js";
import type { Bot } from "./bot";

export type LogCategory = "message" | "member" | "server" | "voice" | "security" | "moderation";

const CATEGORY_OF: Record<string, LogCategory> = {
  messageDelete: "message", messageUpdate: "message", messageBulkDelete: "message",
  memberJoin: "member", memberLeave: "member", memberNick: "member", memberRoles: "member", memberTimeout: "member",
  memberBan: "member", memberUnban: "member", memberBoost: "member", verification: "member",
  channelCreate: "server", channelDelete: "server", channelUpdate: "server", roleCreate: "server", roleDelete: "server",
  roleUpdate: "server", guildUpdate: "server", webhookUpdate: "server", emojiUpdate: "server", threadUpdate: "server",
  voiceJoin: "voice", voiceLeave: "voice", voiceMove: "voice", voiceState: "voice",
  security: "security", moderation: "moderation", tickets: "server", commands: "server", dashboard: "server", applications: "member",
};

const COLORS: Record<LogCategory, string> = { message: "#8B5CF6", member: "#EC4899", server: "#D946EF", voice: "#6D28D9", security: "#EF4444", moderation: "#F59E0B" };

/**
 * Schreibt ein Log-Ereignis: Discord-Kanal (wenn Logging aktiv und Ereignis an)
 * und durchsuchbarer Eintrag für das Dashboard.
 */
export async function guildLog(bot: Bot, guild: Guild, event: string, data: {
  title: string; description?: string; fields?: APIEmbedField[]; userId?: string | null; channelId?: string | null;
  thumbnail?: string | null; overrideChannel?: string | null;
}) {
  const cfg = await bot.mod(guild.id, "logging");
  const cat = CATEGORY_OF[event] ?? "server";
  if (cfg) {
    if (!(cfg.events as string[]).includes(event) && !data.overrideChannel) return;
    if (data.channelId && (cfg.ignoredChannels as string[]).includes(data.channelId)) return;
    if (data.userId) {
      const m = guild.members.cache.get(data.userId);
      if (m && (cfg.ignoredRoles as string[]).some((r) => m.roles.cache.has(r))) return;
      if (m?.user.bot && cfg.ignoreBots && event.startsWith("message")) return;
    }
    await bot.db.logEntry.create({
      data: { guildId: guild.id, event, userId: data.userId ?? null, channelId: data.channelId ?? null, summary: `${data.title}${data.description ? " – " + data.description : ""}`.slice(0, 1000) },
    }).catch(() => undefined);
  }
  const target = data.overrideChannel ?? (cfg ? (cfg[`${cat}Channel`] as string | null) ?? (cfg.defaultChannel as string | null) : null);
  if (!target) return;
  const e = await bot.embed(guild.id, { title: data.title, description: data.description, color: COLORS[cat] });
  if (data.fields?.length) e.addFields(data.fields.slice(0, 25).map((f) => ({ ...f, value: f.value.slice(0, 1024) || "—" })));
  if (data.thumbnail) e.setThumbnail(data.thumbnail);
  e.setTimestamp();
  await bot.send(guild, target, { embeds: [e] });
}
