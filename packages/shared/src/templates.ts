import { l, type L10n } from "./modules/fields";

export interface ServerTemplate {
  id: string;
  name: L10n;
  description: L10n;
  /** Modul -> enabled + Teil-Konfiguration (wird mit bestehender Config zusammengeführt). */
  modules: Record<string, { enabled: boolean; config?: Record<string, unknown> }>;
}

const AUTOMOD_BASE = [
  { name: "Spam", type: "spam", threshold: 6, windowSeconds: 5, actions: ["delete", "timeout", "log"], timeoutMinutes: 5 },
  { name: "Mention-Spam", type: "mentions", threshold: 6, windowSeconds: 5, actions: ["delete", "warn", "log"] },
  { name: "Phishing", type: "phishing", threshold: 1, windowSeconds: 5, actions: ["delete", "timeout", "alert", "log"], timeoutMinutes: 60 },
  { name: "Einladungen", type: "invites", threshold: 1, windowSeconds: 5, actions: ["delete", "log"] },
];

const ESCALATION = [
  { warnings: 2, action: "timeout", durationMinutes: 10 },
  { warnings: 3, action: "timeout", durationMinutes: 60 },
  { warnings: 4, action: "timeout", durationMinutes: 1440 },
  { warnings: 5, action: "review", durationMinutes: 0 },
];

export const SERVER_TEMPLATES: ServerTemplate[] = [
  {
    id: "gaming", name: l("Gaming Community", "Gaming community"), description: l("Level, TempVoice, Giveaways, AutoMod", "Leveling, TempVoice, giveaways, AutoMod"),
    modules: {
      moderation: { enabled: true, config: { escalationEnabled: true, escalation: ESCALATION } },
      automod: { enabled: true, config: { testMode: false, rules: AUTOMOD_BASE } },
      leveling: { enabled: true, config: { voiceEnabled: true } },
      tempvoice: { enabled: true }, giveaways: { enabled: true }, welcome: { enabled: true }, logging: { enabled: true },
      antiraid: { enabled: true },
    },
  },
  {
    id: "roleplay", name: l("Roleplay Community", "Roleplay community"), description: l("Bewerbungen, Teamlisten, Tickets, Verifizierung", "Applications, team lists, tickets, verification"),
    modules: {
      moderation: { enabled: true, config: { escalationEnabled: true, escalation: ESCALATION } },
      applications: { enabled: true }, teamlists: { enabled: true }, tickets: { enabled: true }, verification: { enabled: true, config: { method: "rules" } },
      logging: { enabled: true }, welcome: { enabled: true }, rolemenus: { enabled: true },
    },
  },
  {
    id: "creator", name: l("Content Creator", "Content creator"), description: l("Willkommen, Level, Vorschläge, Starboard", "Welcome, leveling, suggestions, starboard"),
    modules: { welcome: { enabled: true }, leveling: { enabled: true }, suggestions: { enabled: true }, starboard: { enabled: true }, automod: { enabled: true, config: { testMode: false, rules: AUTOMOD_BASE } }, moderation: { enabled: true } },
  },
  {
    id: "support", name: l("Support Server", "Support server"), description: l("Tickets, Auto-Antworten, Logging", "Tickets, auto responses, logging"),
    modules: { tickets: { enabled: true, config: { ratingsEnabled: true, autoCloseHours: 72 } }, autoresponder: { enabled: true }, logging: { enabled: true }, moderation: { enabled: true } },
  },
  {
    id: "development", name: l("Development Community", "Development community"), description: l("Vorschläge, Rollenmenüs, Custom Commands", "Suggestions, role menus, custom commands"),
    modules: { suggestions: { enabled: true }, rolemenus: { enabled: true }, customcommands: { enabled: true }, moderation: { enabled: true }, logging: { enabled: true } },
  },
  {
    id: "large", name: l("Große Community", "Large community"), description: l("Strenger AutoMod, Anti-Raid, Verifizierung, Statistik", "Strict AutoMod, anti-raid, verification, stats"),
    modules: {
      moderation: { enabled: true, config: { escalationEnabled: true, escalation: ESCALATION } },
      automod: { enabled: true, config: { testMode: false, rules: [...AUTOMOD_BASE, { name: "Caps", type: "caps", threshold: 80, windowSeconds: 5, actions: ["delete", "log"] }] } },
      antiraid: { enabled: true, config: { joinThreshold: 15, minAccountAgeDays: 3 } }, verification: { enabled: true }, logging: { enabled: true }, statchannels: { enabled: true }, leveling: { enabled: true },
    },
  },
  {
    id: "private", name: l("Private Community", "Private community"), description: l("Manuelle Verifizierung, Logging", "Manual verification, logging"),
    modules: { verification: { enabled: true, config: { method: "manual" } }, logging: { enabled: true }, moderation: { enabled: true } },
  },
  {
    id: "security", name: l("Security Focused", "Security focused"), description: l("Alle Schutzsysteme mit konservativen Werten", "All protection systems with conservative values"),
    modules: {
      moderation: { enabled: true, config: { escalationEnabled: true, escalation: ESCALATION } },
      automod: { enabled: true, config: { testMode: true, rules: AUTOMOD_BASE } }, antiraid: { enabled: true }, antinuke: { enabled: true, config: { action: "alert" } },
      honeypot: { enabled: true, config: { testMode: true } }, verification: { enabled: true, config: { method: "math", minAccountAgeDays: 3 } }, logging: { enabled: true },
    },
  },
];
