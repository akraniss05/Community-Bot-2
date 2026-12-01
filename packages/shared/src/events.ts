/** Redis-Kanäle zwischen API und Bot. */
export const CHANNEL_CONFIG = "liverylab:config";
export const CHANNEL_ACTIONS = "liverylab:actions";

export type ConfigEvent = { type: "moduleUpdated"; guildId: string; module: string } | { type: "guildUpdated"; guildId: string };

export type ActionEvent =
  | { type: "publishPanel"; guildId: string; module: string; index?: number; requestedBy: string; requestId: string }
  | { type: "sendEmbed"; guildId: string; channelId: string; embed: Record<string, unknown>; requestedBy: string; requestId: string }
  | { type: "createGiveaway"; guildId: string; giveawayId: string; requestId: string; requestedBy: string }
  | { type: "endGiveaway"; guildId: string; giveawayId: string; reroll?: boolean; requestId: string; requestedBy: string }
  | { type: "endRaid"; guildId: string; requestId: string; requestedBy: string }
  | { type: "releaseMember"; guildId: string; userId: string; requestId: string; requestedBy: string }
  | { type: "leaveGuild"; guildId: string; requestId: string; requestedBy: string };

export const ACTION_RESULT_PREFIX = "liverylab:action-result:";
export const BOT_STATUS_KEY = "liverylab:bot-status";
