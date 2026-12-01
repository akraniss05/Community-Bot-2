import {
  bool, chan, chans, l, MINUTES, num, role, roles, SECONDS, sel, str,
  type Field, type L10n,
} from "./fields";

export type ModuleCategory = "core" | "community" | "moderation" | "security" | "voice" | "support" | "tools";

export interface ModuleDefinition {
  id: string;
  name: L10n;
  description: L10n;
  category: ModuleCategory;
  icon: string; // lucide icon name
  /** core-Module sind immer aktiv. */
  alwaysOn?: boolean;
  defaultEnabled: boolean;
  /** Dashboard kann Panel im Discord veröffentlichen. */
  publishable?: boolean;
  fields: Field[];
}

const S = {
  general: l("Allgemein", "General"),
  channels: l("Kanäle", "Channels"),
  roles: l("Rollen", "Roles"),
  messages: l("Nachrichten", "Messages"),
  limits: l("Schwellenwerte", "Thresholds"),
  actions: l("Aktionen", "Actions"),
  exempt: l("Ausnahmen", "Exceptions"),
};

const AUTOMOD_TYPES: [string, L10n][] = [
  ["spam", l("Nachrichtenspam", "Message spam")],
  ["duplicates", l("Wiederholte Nachrichten", "Repeated messages")],
  ["mentions", l("Mention-Spam", "Mention spam")],
  ["massmention", l("@everyone/@here", "@everyone/@here")],
  ["emoji", l("Emoji-Spam", "Emoji spam")],
  ["caps", l("Großbuchstaben (%)", "Caps (%)")],
  ["words", l("Verbotene Wörter", "Blocked words")],
  ["invites", l("Discord-Einladungen", "Discord invites")],
  ["links", l("Externe Links", "External links")],
  ["phishing", l("Phishing/Scam", "Phishing/scam")],
  ["attachments", l("Dateitypen", "File types")],
  ["length", l("Nachrichtenlänge", "Message length")],
  ["zalgo", l("Unicode-Spam", "Unicode spam")],
  ["webhook", l("Verdächtige Webhooks", "Suspicious webhooks")],
];

const LOG_EVENTS: [string, L10n][] = [
  ["messageDelete", l("Nachricht gelöscht", "Message deleted")],
  ["messageUpdate", l("Nachricht bearbeitet", "Message edited")],
  ["messageBulkDelete", l("Massenlöschung", "Bulk delete")],
  ["memberJoin", l("Beitritt", "Member join")],
  ["memberLeave", l("Austritt", "Member leave")],
  ["memberNick", l("Nickname geändert", "Nickname change")],
  ["memberRoles", l("Rollen geändert", "Roles changed")],
  ["memberTimeout", l("Timeout", "Timeout")],
  ["memberBan", l("Ban", "Ban")],
  ["memberUnban", l("Unban", "Unban")],
  ["memberBoost", l("Boost", "Boost")],
  ["channelCreate", l("Kanal erstellt", "Channel created")],
  ["channelDelete", l("Kanal gelöscht", "Channel deleted")],
  ["channelUpdate", l("Kanal bearbeitet", "Channel updated")],
  ["roleCreate", l("Rolle erstellt", "Role created")],
  ["roleDelete", l("Rolle gelöscht", "Role deleted")],
  ["roleUpdate", l("Rolle bearbeitet", "Role updated")],
  ["guildUpdate", l("Server geändert", "Server updated")],
  ["webhookUpdate", l("Webhooks geändert", "Webhooks updated")],
  ["emojiUpdate", l("Emojis/Sticker", "Emojis/stickers")],
  ["threadUpdate", l("Threads", "Threads")],
  ["voiceJoin", l("Voice beigetreten", "Voice join")],
  ["voiceLeave", l("Voice verlassen", "Voice leave")],
  ["voiceMove", l("Voice gewechselt", "Voice move")],
  ["voiceState", l("Mute/Deafen/Stream", "Mute/deafen/stream")],
  ["moderation", l("Moderation", "Moderation")],
  ["security", l("Sicherheit", "Security")],
  ["tickets", l("Tickets", "Tickets")],
  ["commands", l("Befehle", "Commands")],
  ["dashboard", l("Dashboard-Änderungen", "Dashboard changes")],
  ["applications", l("Bewerbungen", "Applications")],
  ["verification", l("Verifizierung", "Verification")],
];
export const LOG_EVENT_KEYS = LOG_EVENTS.map(([k]) => k);

export const MODULES: ModuleDefinition[] = [
  {
    id: "general", category: "core", icon: "Settings", alwaysOn: true, defaultEnabled: true,
    name: l("Allgemein", "General"), description: l("Sprache, Farben, Bot-Rechte im Dashboard", "Language, colors, dashboard access"),
    fields: [
      sel("language", l("Sprache", "Language"), "de", [["de", l("Deutsch", "German")], ["en", l("Englisch", "English")]]),
      { key: "embedColor", type: "color", default: "#8B5CF6", label: l("Embed-Farbe", "Embed color") },
      roles("dashboardManagers", l("Dashboard-Manager-Rollen", "Dashboard manager roles"), {
        help: l("Mitglieder mit diesen Rollen dürfen Einstellungen ändern (zusätzlich zu Admins).", "Members with these roles can change settings (besides admins)."),
      }),
      roles("dashboardModerators", l("Dashboard-Moderator-Rollen", "Dashboard moderator roles"), {
        help: l("Dürfen Fälle, Tickets und Logs sehen.", "Can view cases, tickets and logs."),
      }),
      roles("analyticsViewers", l("Analytics-Viewer-Rollen", "Analytics viewer roles")),
    ],
  },
  {
    id: "moderation", category: "moderation", icon: "Shield", defaultEnabled: true,
    name: l("Moderation", "Moderation"), description: l("Befehle, Fälle, Eskalation, Einsprüche", "Commands, cases, escalation, appeals"),
    fields: [
      chan("logChannel", l("Moderations-Log", "Moderation log"), "text", { section: S.channels }),
      chan("reportChannel", l("Report-Kanal (/report)", "Report channel (/report)"), "text", { section: S.channels }),
      chan("appealChannel", l("Einspruchs-Kanal", "Appeal channel"), "text", { section: S.channels, help: l("Leer = Einsprüche aus.", "Empty = appeals off.") }),
      roles("modRoles", l("Moderator-Rollen", "Moderator roles"), { section: S.roles, help: l("Dürfen Mod-Befehle nutzen, zusätzlich zu Discord-Rechten.", "May use mod commands, in addition to Discord permissions.") }),
      roles("protectedRoles", l("Geschützte Rollen", "Protected roles"), { section: S.roles, help: l("Mitglieder mit diesen Rollen können nicht bestraft werden.", "Members with these roles cannot be punished.") }),
      bool("dmOnAction", l("Betroffene per DM informieren", "DM affected users"), true, { section: S.general }),
      bool("requireReason", l("Grund verpflichtend", "Reason required"), false, { section: S.general }),
      bool("confirmCritical", l("Bestätigung bei Ban/Softban/Purge", "Confirm ban/softban/purge"), true, { section: S.general }),
      num("warnExpiryDays", l("Verwarnungen verfallen nach", "Warnings expire after"), 0, 0, 3650, { unit: l("Tagen (0 = nie)", "days (0 = never)"), section: S.general }),
      { key: "presetReasons", type: "stringList", default: ["Spam", "Beleidigung", "Werbung", "Regelverstoß"], maxItems: 25, maxLength: 100, label: l("Vorgefertigte Gründe", "Preset reasons"), section: S.general },
      bool("escalationEnabled", l("Automatische Eskalation", "Automatic escalation"), true, { section: l("Eskalation", "Escalation") }),
      {
        key: "escalation", type: "list", maxItems: 15, itemLabel: l("Stufe", "Step"), section: l("Eskalation", "Escalation"),
        label: l("Eskalationsstufen", "Escalation steps"),
        help: l("Wird bei Erreichen der Anzahl aktiver Verwarnungen ausgelöst.", "Triggered when active warning count is reached."),
        itemFields: [
          num("warnings", l("Ab Verwarnungen", "At warnings"), 2, 1, 100),
          sel("action", l("Aktion", "Action"), "timeout", [
            ["timeout", l("Timeout", "Timeout")], ["kick", l("Kick", "Kick")], ["ban", l("Ban", "Ban")],
            ["review", l("Prüfung durch Administration", "Admin review")],
          ]),
          num("durationMinutes", l("Dauer", "Duration"), 10, 0, 40320, { unit: l("Minuten (Ban: 0 = permanent)", "minutes (ban: 0 = permanent)") }),
        ],
      },
    ],
  },
  {
    id: "automod", category: "moderation", icon: "ShieldCheck", defaultEnabled: false,
    name: l("AutoMod", "AutoMod"), description: l("Regelbasierter Auto-Moderator mit Testmodus", "Rule-based auto moderator with test mode"),
    fields: [
      chan("logChannel", l("AutoMod-Log", "AutoMod log"), "text"),
      bool("testMode", l("Testmodus (nur protokollieren)", "Test mode (log only)"), true, { help: l("Regeln werden simuliert, keine Aktionen.", "Rules are simulated, no actions.") }),
      roles("exemptRoles", l("Ausgenommene Rollen", "Exempt roles"), { section: S.exempt }),
      chans("exemptChannels", l("Ausgenommene Kanäle", "Exempt channels"), "text", { section: S.exempt }),
      {
        key: "rules", type: "list", maxItems: 40, itemLabel: l("Regel", "Rule"), label: l("Regeln", "Rules"),
        itemFields: [
          str("name", l("Name", "Name"), "Neue Regel", 60),
          bool("enabled", l("Aktiv", "Enabled"), true),
          num("priority", l("Priorität", "Priority"), 50, 0, 100),
          sel("type", l("Erkennung", "Detection"), "spam", AUTOMOD_TYPES),
          num("threshold", l("Schwellenwert", "Threshold"), 5, 1, 4000, { help: l("Spam: Nachrichten, Mentions: Anzahl, Caps: %, Länge: Zeichen.", "Spam: messages, mentions: count, caps: %, length: chars.") }),
          num("windowSeconds", l("Zeitfenster", "Time window"), 5, 1, 3600, { unit: SECONDS }),
          { key: "words", type: "stringList", default: [], maxItems: 500, maxLength: 100, label: l("Wörter / Domains / Endungen", "Words / domains / extensions"), help: l("Wörter: Sperrliste. Links: erlaubte Domains. Dateien: verbotene Endungen.", "Words: blocklist. Links: allowed domains. Files: blocked extensions.") },
          { key: "actions", type: "multiselect", default: ["delete", "log"], label: l("Aktionen", "Actions"), options: [
            { value: "delete", label: l("Löschen", "Delete") }, { value: "warn", label: l("Verwarnen", "Warn") },
            { value: "timeout", label: l("Timeout", "Timeout") }, { value: "alert", label: l("Mods alarmieren", "Alert mods") },
            { value: "log", label: l("Protokollieren", "Log") }, { value: "review", label: l("Manuelle Prüfung", "Manual review") },
          ] },
          num("timeoutMinutes", l("Timeout-Dauer", "Timeout duration"), 10, 1, 40320, { unit: MINUTES }),
          roles("exemptRoles", l("Ausgenommene Rollen", "Exempt roles")),
          chans("exemptChannels", l("Ausgenommene Kanäle", "Exempt channels"), "text"),
          str("message", l("Warnnachricht", "Warning message"), "{user}, deine Nachricht verstößt gegen die Regeln.", 500),
          chan("logChannel", l("Eigener Log-Kanal", "Own log channel"), "text"),
        ],
      },
    ],
  },
  {
    id: "antiraid", category: "security", icon: "Siren", defaultEnabled: false,
    name: l("Anti-Raid", "Anti-Raid"), description: l("Erkennt Join-Wellen und junge Accounts", "Detects join waves and young accounts"),
    fields: [
      num("joinThreshold", l("Beitritte für Alarm", "Joins for alert"), 10, 3, 500, { section: S.limits }),
      num("joinWindowSeconds", l("Zeitfenster", "Time window"), 15, 5, 600, { unit: SECONDS, section: S.limits }),
      num("minAccountAgeDays", l("Mindestalter Account", "Minimum account age"), 0, 0, 365, { unit: l("Tage (0 = aus)", "days (0 = off)"), section: S.limits }),
      { key: "suspiciousNames", type: "stringList", default: [], maxItems: 50, maxLength: 60, label: l("Verdächtige Namensmuster", "Suspicious name patterns"), help: l("Einfacher Text, Groß/Klein egal. * als Platzhalter.", "Plain text, case-insensitive. * as wildcard."), section: S.limits },
      sel("raidAction", l("Aktion im Raid-Modus", "Action in raid mode"), "quarantine", [
        ["alert", l("Nur alarmieren", "Alert only")], ["quarantine", l("Neue Mitglieder in Quarantäne", "Quarantine new members")],
        ["kick", l("Neue Mitglieder kicken", "Kick new members")],
      ], { section: S.actions }),
      sel("youngAccountAction", l("Aktion bei jungem Account", "Action for young accounts"), "quarantine", [
        ["alert", l("Nur alarmieren", "Alert only")], ["quarantine", l("Quarantäne", "Quarantine")], ["kick", l("Kick", "Kick")],
      ], { section: S.actions }),
      role("quarantineRole", l("Quarantäne-Rolle", "Quarantine role"), { section: S.roles }),
      chan("alertChannel", l("Alarm-Kanal", "Alert channel"), "text", { section: S.channels }),
      roles("alertRoles", l("Zu pingende Rollen", "Roles to ping"), { section: S.roles }),
      num("autoResetMinutes", l("Raid-Modus endet nach", "Raid mode ends after"), 15, 1, 1440, { unit: MINUTES, section: S.actions }),
      bool("lockdownSlowmode", l("Slowmode in Textkanälen bei Raid", "Slowmode in text channels during raid"), false, { section: S.actions, advanced: true }),
    ],
  },
  {
    id: "antinuke", category: "security", icon: "Bomb", defaultEnabled: false,
    name: l("Anti-Nuke", "Anti-Nuke"), description: l("Schutz vor Massen-Löschungen durch kompromittierte Accounts", "Protection against mass deletions"),
    fields: [
      num("windowSeconds", l("Zeitfenster", "Time window"), 60, 10, 3600, { unit: SECONDS }),
      num("channelDelete", l("Kanal-Löschungen", "Channel deletions"), 3, 1, 100, { section: S.limits }),
      num("channelCreate", l("Kanal-Erstellungen", "Channel creations"), 8, 1, 100, { section: S.limits }),
      num("roleDelete", l("Rollen-Löschungen", "Role deletions"), 3, 1, 100, { section: S.limits }),
      num("roleUpdate", l("Rechte-Änderungen an Rollen", "Role permission changes"), 5, 1, 100, { section: S.limits }),
      num("ban", l("Bans", "Bans"), 5, 1, 100, { section: S.limits }),
      num("kick", l("Kicks", "Kicks"), 5, 1, 100, { section: S.limits }),
      num("webhookCreate", l("Webhook-Erstellungen", "Webhook creations"), 3, 1, 100, { section: S.limits }),
      num("botAdd", l("Bot-Einladungen", "Bot additions"), 1, 1, 50, { section: S.limits }),
      sel("action", l("Gegenmaßnahme", "Countermeasure"), "strip", [
        ["alert", l("Nur alarmieren", "Alert only")],
        ["strip", l("Gefährliche Rollen entziehen", "Strip dangerous roles")],
        ["ban", l("Verursacher bannen", "Ban executor")],
      ], { section: S.actions, help: l("Nur bei eindeutigem Audit-Log-Eintrag und ausreichender Rollenhierarchie.", "Only with clear audit log entry and sufficient role hierarchy.") }),
      { key: "trustedUsers", type: "stringList", default: [], maxItems: 50, maxLength: 20, label: l("Vertrauensliste (User-IDs)", "Trusted list (user IDs)"), section: S.exempt },
      roles("trustedRoles", l("Vertrauenswürdige Rollen", "Trusted roles"), { section: S.exempt }),
      chan("alertChannel", l("Alarm-Kanal", "Alert channel"), "text", { section: S.channels }),
      roles("alertRoles", l("Zu pingende Rollen", "Roles to ping"), { section: S.roles }),
    ],
  },
  {
    id: "honeypot", category: "security", icon: "Bug", defaultEnabled: false, publishable: true,
    name: l("Honeypot", "Honeypot"), description: l("Fallen-Kanäle und -Buttons für Spam-Bots", "Trap channels and buttons for spam bots"),
    fields: [
      chans("channels", l("Honeypot-Kanäle", "Honeypot channels"), "text", { help: l("Jede Nachricht hier löst aus.", "Any message here triggers.") }),
      chan("panelChannel", l("Kanal für Honeypot-Button", "Channel for honeypot button"), "text"),
      str("panelText", l("Text des Fallen-Panels", "Trap panel text"), "Dieser Kanal ist nur für Systemzwecke. Bitte nichts anklicken.", 1000, { multiline: true }),
      str("buttonLabel", l("Button-Text", "Button label"), "Rolle erhalten", 80),
      sel("action", l("Aktion", "Action"), "quarantine", [
        ["alert", l("Nur melden", "Report only")], ["quarantine", l("Quarantäne", "Quarantine")],
        ["timeout", l("Timeout", "Timeout")], ["kick", l("Kick", "Kick")], ["ban", l("Ban", "Ban")],
      ]),
      num("timeoutMinutes", l("Timeout-Dauer", "Timeout duration"), 60, 1, 40320, { unit: MINUTES }),
      role("quarantineRole", l("Quarantäne-Rolle", "Quarantine role")),
      roles("trustedRoles", l("Whitelist-Rollen", "Whitelisted roles")),
      bool("deleteMessage", l("Nachricht löschen", "Delete message"), true),
      bool("testMode", l("Testmodus", "Test mode"), true),
      chan("alertChannel", l("Sicherheitsmeldungen", "Security alerts"), "text"),
    ],
  },
  {
    id: "verification", category: "security", icon: "BadgeCheck", defaultEnabled: false, publishable: true,
    name: l("Verifizierung", "Verification"), description: l("Button, Rechenaufgabe, Regeln, Frage oder manuell", "Button, math, rules, question or manual"),
    fields: [
      sel("method", l("Methode", "Method"), "button", [
        ["button", l("Button", "Button")], ["math", l("Rechenaufgabe", "Math")], ["rules", l("Regelbestätigung", "Rules")],
        ["question", l("Sicherheitsfrage", "Security question")], ["manual", l("Manuelle Freigabe", "Manual approval")],
      ]),
      chan("panelChannel", l("Panel-Kanal", "Panel channel"), "text", { section: S.channels }),
      chan("logChannel", l("Verifizierungs-Log", "Verification log"), "text", { section: S.channels }),
      chan("reviewChannel", l("Kanal für manuelle Prüfung", "Manual review channel"), "text", { section: S.channels }),
      role("unverifiedRole", l("Nicht-verifiziert-Rolle", "Unverified role"), { section: S.roles }),
      role("verifiedRole", l("Verifiziert-Rolle", "Verified role"), { section: S.roles }),
      roles("removeRoles", l("Zu entfernende Rollen", "Roles to remove"), { section: S.roles }),
      num("minAccountAgeDays", l("Mindestalter Account", "Minimum account age"), 0, 0, 365, { unit: l("Tage", "days"), section: S.limits }),
      num("waitSeconds", l("Wartezeit nach Beitritt", "Wait after join"), 0, 0, 3600, { unit: SECONDS, section: S.limits }),
      num("maxAttempts", l("Maximale Fehlversuche", "Max failed attempts"), 3, 1, 10, { section: S.limits }),
      sel("failAction", l("Bei zu vielen Fehlversuchen", "On too many failures"), "none", [["none", l("Nichts", "Nothing")], ["kick", l("Kick", "Kick")]], { section: S.limits }),
      str("panelTitle", l("Panel-Titel", "Panel title"), "Verifizierung", 256, { section: S.messages }),
      str("panelDescription", l("Panel-Text", "Panel text"), "Klicke auf den Button, um Zugang zum Server zu erhalten.", 2000, { multiline: true, section: S.messages }),
      str("buttonLabel", l("Button-Text", "Button label"), "Verifizieren", 80, { section: S.messages }),
      str("rulesText", l("Regeltext", "Rules text"), "", 3000, { multiline: true, section: S.messages }),
      str("question", l("Sicherheitsfrage", "Security question"), "", 200, { section: S.messages }),
      str("answer", l("Richtige Antwort", "Correct answer"), "", 100, { section: S.messages, help: l("Groß/Klein egal.", "Case-insensitive.") }),
      str("successMessage", l("Erfolgsnachricht", "Success message"), "Du bist jetzt verifiziert. Willkommen!", 500, { section: S.messages }),
      str("failMessage", l("Fehlernachricht", "Failure message"), "Das war leider falsch. Versuche es erneut.", 500, { section: S.messages }),
    ],
  },
  {
    id: "welcome", category: "community", icon: "Hand", defaultEnabled: false,
    name: l("Welcome & Leave", "Welcome & Leave"), description: l("Begrüßung, Abschied, Boosts, Meilensteine", "Welcome, leave, boosts, milestones"),
    fields: [
      bool("welcomeEnabled", l("Willkommensnachricht", "Welcome message"), true, { section: l("Willkommen", "Welcome") }),
      chan("welcomeChannel", l("Kanal", "Channel"), "text", { section: l("Willkommen", "Welcome") }),
      str("welcomeMessage", l("Nachricht", "Message"), "Willkommen {user} auf **{server}**! Du bist Mitglied #{membercount}.", 2000, { multiline: true, section: l("Willkommen", "Welcome") }),
      str("returningMessage", l("Nachricht für Rückkehrer", "Returning member message"), "Willkommen zurück, {user}!", 2000, { multiline: true, section: l("Willkommen", "Welcome"), help: l("Leer = normale Nachricht.", "Empty = normal message.") }),
      bool("useEmbed", l("Als Embed", "As embed"), true, { section: l("Willkommen", "Welcome") }),
      str("embedTitle", l("Embed-Titel", "Embed title"), "Neues Mitglied", 256, { section: l("Willkommen", "Welcome") }),
      { key: "embedColor", type: "color", default: "#EC4899", label: l("Embed-Farbe", "Embed color"), section: l("Willkommen", "Welcome") },
      bool("showAvatar", l("Avatar anzeigen", "Show avatar"), true, { section: l("Willkommen", "Welcome") }),
      str("bannerUrl", l("Banner-URL (https)", "Banner URL (https)"), "", 500, { section: l("Willkommen", "Welcome") }),
      bool("separateBots", l("Bots nicht begrüßen", "Don't greet bots"), true, { section: l("Willkommen", "Welcome") }),
      bool("dmEnabled", l("Zusätzlich per DM", "Also via DM"), false, { section: l("Direktnachricht", "Direct message") }),
      str("dmMessage", l("DM-Text", "DM text"), "Willkommen auf {server}! Lies bitte die Regeln.", 2000, { multiline: true, section: l("Direktnachricht", "Direct message") }),
      bool("leaveEnabled", l("Abschiedsnachricht", "Leave message"), false, { section: l("Abschied", "Leave") }),
      chan("leaveChannel", l("Kanal", "Channel"), "text", { section: l("Abschied", "Leave") }),
      str("leaveMessage", l("Nachricht", "Message"), "**{username}** hat den Server verlassen.", 2000, { multiline: true, section: l("Abschied", "Leave") }),
      bool("boostEnabled", l("Boost-Nachricht", "Boost message"), false, { section: l("Boosts", "Boosts") }),
      chan("boostChannel", l("Kanal", "Channel"), "text", { section: l("Boosts", "Boosts") }),
      str("boostMessage", l("Nachricht", "Message"), "Danke für den Boost, {user}! Wir haben jetzt {boostcount} Boosts.", 2000, { multiline: true, section: l("Boosts", "Boosts") }),
      bool("milestonesEnabled", l("Mitglieder-Meilensteine", "Member milestones"), false, { section: l("Meilensteine", "Milestones") }),
      num("milestoneEvery", l("Alle X Mitglieder", "Every X members"), 100, 10, 100000, { section: l("Meilensteine", "Milestones") }),
      chan("milestoneChannel", l("Kanal", "Channel"), "text", { section: l("Meilensteine", "Milestones") }),
    ],
  },
  {
    id: "autoroles", category: "community", icon: "UserPlus", defaultEnabled: false,
    name: l("Autorollen", "Auto roles"), description: l("Rollen beim Beitritt, auch verzögert", "Roles on join, optionally delayed"),
    fields: [
      roles("roles", l("Rollen für Mitglieder", "Roles for members")),
      roles("botRoles", l("Rollen für Bots", "Roles for bots")),
      num("delaySeconds", l("Verzögerung", "Delay"), 0, 0, 86400, { unit: SECONDS }),
      bool("requireVerification", l("Erst nach Verifizierung", "Only after verification"), false),
    ],
  },
  {
    id: "rolemenus", category: "community", icon: "ListChecks", defaultEnabled: false, publishable: true,
    name: l("Rollenmenüs", "Role menus"), description: l("Button- und Select-Menü-Rollen", "Button and select menu roles"),
    fields: [
      {
        key: "menus", type: "list", maxItems: 25, itemLabel: l("Menü", "Menu"), label: l("Menüs", "Menus"),
        itemFields: [
          chan("channel", l("Kanal", "Channel"), "text"),
          str("title", l("Titel", "Title"), "Rollen auswählen", 256),
          str("description", l("Beschreibung", "Description"), "Wähle deine Rollen.", 2000, { multiline: true }),
          sel("mode", l("Darstellung", "Style"), "buttons", [["buttons", l("Buttons", "Buttons")], ["select", l("Auswahlmenü", "Select menu")]]),
          { key: "roles", type: "roles", max: 25, label: l("Rollen", "Roles") },
          bool("exclusive", l("Nur eine Rolle (exklusiv)", "Only one role (exclusive)"), false),
          num("maxSelect", l("Maximale Auswahl", "Max selection"), 25, 1, 25),
          role("requiredRole", l("Benötigte Rolle", "Required role")),
        ],
      },
    ],
  },
  {
    id: "leveling", category: "community", icon: "Trophy", defaultEnabled: false,
    name: l("Level & XP", "Leveling & XP"), description: l("XP, Level-Rollen, Ranglisten", "XP, level roles, leaderboards"),
    fields: [
      num("xpMin", l("Min. XP pro Nachricht", "Min XP per message"), 15, 0, 1000, { section: l("XP", "XP") }),
      num("xpMax", l("Max. XP pro Nachricht", "Max XP per message"), 25, 0, 1000, { section: l("XP", "XP") }),
      num("cooldownSeconds", l("XP-Cooldown", "XP cooldown"), 60, 0, 3600, { unit: SECONDS, section: l("XP", "XP") }),
      num("minMessageLength", l("Mindestlänge (Anti-Farming)", "Min length (anti-farming)"), 3, 0, 200, { section: l("XP", "XP") }),
      bool("voiceEnabled", l("XP für Voice", "Voice XP"), false, { section: l("XP", "XP") }),
      num("voiceXpPerMinute", l("Voice-XP pro Minute", "Voice XP per minute"), 5, 0, 100, { section: l("XP", "XP") }),
      chans("noXpChannels", l("Kanäle ohne XP", "No-XP channels"), "any", { section: S.exempt }),
      roles("noXpRoles", l("Rollen ohne XP", "No-XP roles"), { section: S.exempt }),
      {
        key: "multipliers", type: "list", maxItems: 25, itemLabel: l("Multiplikator", "Multiplier"), section: l("Multiplikatoren", "Multipliers"),
        label: l("Rollen-/Kanal-Multiplikatoren", "Role/channel multipliers"),
        itemFields: [role("role", l("Rolle", "Role")), chan("channel", l("Kanal", "Channel"), "any"), num("percent", l("Prozent", "Percent"), 150, 0, 1000)],
      },
      bool("announce", l("Level-Up ankündigen", "Announce level up"), true, { section: S.messages }),
      chan("announceChannel", l("Level-Up-Kanal (leer = gleicher Kanal)", "Level-up channel (empty = same)"), "text", { section: S.messages }),
      str("levelUpMessage", l("Level-Up-Nachricht", "Level-up message"), "GG {user}, du bist jetzt Level **{level}**!", 1000, { multiline: true, section: S.messages }),
      bool("stackRoles", l("Level-Rollen behalten", "Keep previous level roles"), true, { section: l("Level-Rollen", "Level roles") }),
      {
        key: "levelRoles", type: "list", maxItems: 50, itemLabel: l("Belohnung", "Reward"), section: l("Level-Rollen", "Level roles"),
        label: l("Level-Rollen", "Level roles"),
        itemFields: [num("level", l("Level", "Level"), 5, 1, 1000), role("role", l("Rolle", "Role"))],
      },
    ],
  },
  {
    id: "giveaways", category: "community", icon: "Gift", defaultEnabled: false,
    name: l("Giveaways", "Giveaways"), description: l("Faire Gewinnspiele mit Bedingungen", "Fair giveaways with requirements"),
    fields: [
      roles("managerRoles", l("Giveaway-Manager", "Giveaway managers")),
      bool("dmWinners", l("Gewinner per DM benachrichtigen", "DM winners"), true),
      {
        key: "bonusEntries", type: "list", maxItems: 20, itemLabel: l("Bonus", "Bonus"), label: l("Bonus-Teilnahmen", "Bonus entries"),
        itemFields: [role("role", l("Rolle", "Role")), num("entries", l("Zusätzliche Lose", "Extra entries"), 1, 1, 10)],
      },
    ],
  },
  {
    id: "suggestions", category: "community", icon: "Lightbulb", defaultEnabled: false,
    name: l("Vorschläge", "Suggestions"), description: l("Vorschläge mit Abstimmung und Status", "Suggestions with voting and status"),
    fields: [
      chan("channel", l("Vorschlagskanal", "Suggestion channel"), "text"),
      roles("reviewRoles", l("Team-Rollen für Status", "Team roles for status")),
      bool("createThreads", l("Diskussions-Thread erstellen", "Create discussion thread"), true),
      bool("anonymous", l("Ersteller ausblenden", "Hide author"), false),
      bool("dmOnStatus", l("Ersteller bei Statusänderung informieren", "DM author on status change"), true),
    ],
  },
  {
    id: "logging", category: "core", icon: "ScrollText", defaultEnabled: false,
    name: l("Logging", "Logging"), description: l("Jedes Ereignis einzeln schaltbar", "Every event individually toggleable"),
    fields: [
      chan("defaultChannel", l("Standard-Log-Kanal", "Default log channel"), "text", { section: S.channels }),
      chan("messageChannel", l("Nachrichten-Logs", "Message logs"), "text", { section: S.channels }),
      chan("memberChannel", l("Mitglieder-Logs", "Member logs"), "text", { section: S.channels }),
      chan("serverChannel", l("Server-Logs", "Server logs"), "text", { section: S.channels }),
      chan("voiceChannel", l("Voice-Logs", "Voice logs"), "text", { section: S.channels }),
      chan("securityChannel", l("Sicherheits-Logs", "Security logs"), "text", { section: S.channels }),
      { key: "events", type: "multiselect", default: LOG_EVENT_KEYS, options: LOG_EVENTS.map(([value, label]) => ({ value, label })), label: l("Aktive Ereignisse", "Active events") },
      chans("ignoredChannels", l("Ignorierte Kanäle", "Ignored channels"), "any", { section: S.exempt }),
      roles("ignoredRoles", l("Ignorierte Rollen", "Ignored roles"), { section: S.exempt }),
      bool("ignoreBots", l("Bots ignorieren", "Ignore bots"), true, { section: S.exempt }),
      num("retentionDays", l("Aufbewahrung im Dashboard", "Dashboard retention"), 30, 1, 365, { unit: l("Tage", "days") }),
    ],
  },
  {
    id: "tempvoice", category: "voice", icon: "Mic", defaultEnabled: false,
    name: l("TempVoice", "TempVoice"), description: l("Join-to-Create mit Bedienpanel", "Join-to-create with control panel"),
    fields: [
      {
        key: "creators", type: "list", maxItems: 10, itemLabel: l("Join-to-Create", "Join-to-create"), label: l("Join-to-Create-Kanäle", "Join-to-create channels"),
        itemFields: [
          chan("channel", l("Join-Kanal", "Join channel"), "voice"),
          chan("category", l("Zielkategorie", "Target category"), "category"),
          str("nameTemplate", l("Namensvorlage", "Name template"), "🔊 {displayname}", 100),
          num("userLimit", l("Standard-Limit (0 = offen)", "Default limit (0 = none)"), 0, 0, 99),
          num("bitrateKbps", l("Bitrate", "Bitrate"), 64, 8, 384, { unit: l("kbps", "kbps") }),
        ],
      },
      num("maxUserLimit", l("Maximales Benutzerlimit", "Max user limit"), 99, 1, 99),
      num("deleteDelaySeconds", l("Löschverzögerung", "Delete delay"), 5, 0, 600, { unit: SECONDS }),
      num("cooldownSeconds", l("Erstellungs-Cooldown", "Creation cooldown"), 10, 0, 600, { unit: SECONDS }),
      num("maxChannels", l("Max. temporäre Kanäle", "Max temp channels"), 50, 1, 450),
      roles("allowedRoles", l("Erlaubte Rollen (leer = alle)", "Allowed roles (empty = all)")),
      bool("autoTransfer", l("Eigentümer automatisch übertragen", "Auto transfer ownership"), true),
      bool("sendPanel", l("Bedienpanel im Kanal-Chat senden", "Send control panel in channel chat"), true),
    ],
  },
  {
    id: "tickets", category: "support", icon: "LifeBuoy", defaultEnabled: false, publishable: true,
    name: l("Tickets", "Tickets"), description: l("Panels, Kategorien, Claim, Transcripts", "Panels, categories, claim, transcripts"),
    fields: [
      chan("panelChannel", l("Panel-Kanal", "Panel channel"), "text", { section: l("Panel", "Panel") }),
      str("panelTitle", l("Panel-Titel", "Panel title"), "Support", 256, { section: l("Panel", "Panel") }),
      str("panelDescription", l("Panel-Text", "Panel text"), "Wähle eine Kategorie, um ein Ticket zu öffnen.", 2000, { multiline: true, section: l("Panel", "Panel") }),
      sel("mode", l("Ticket-Art", "Ticket type"), "channel", [["channel", l("Privater Kanal", "Private channel")], ["thread", l("Privater Thread", "Private thread")]], { section: S.general }),
      chan("defaultCategory", l("Standard-Kategorie", "Default category"), "category", { section: S.general }),
      roles("supportRoles", l("Support-Team", "Support team"), { section: S.roles }),
      roles("blacklistRoles", l("Gesperrte Rollen", "Blacklisted roles"), { section: S.roles }),
      num("maxOpenPerUser", l("Max. offene Tickets pro Nutzer", "Max open tickets per user"), 1, 1, 10, { section: S.limits }),
      num("autoCloseHours", l("Auto-Schließen bei Inaktivität", "Auto-close on inactivity"), 0, 0, 720, { unit: l("Stunden (0 = aus)", "hours (0 = off)"), section: S.limits }),
      chan("logChannel", l("Ticket-Log", "Ticket log"), "text", { section: S.channels }),
      chan("transcriptChannel", l("Transcript-Kanal", "Transcript channel"), "text", { section: S.channels }),
      bool("ratingsEnabled", l("Bewertung nach Schließen", "Rating after close"), true, { section: S.general }),
      str("openMessage", l("Begrüßung im Ticket", "Ticket greeting"), "Hallo {user}, das Team meldet sich gleich bei dir.", 2000, { multiline: true, section: S.messages }),
      {
        key: "categories", type: "list", maxItems: 25, itemLabel: l("Kategorie", "Category"), label: l("Ticket-Kategorien", "Ticket categories"),
        itemFields: [
          str("name", l("Name", "Name"), "Allgemein", 80),
          str("emoji", l("Emoji", "Emoji"), "🎫", 32),
          str("description", l("Beschreibung", "Description"), "", 100),
          chan("category", l("Discord-Kategorie", "Discord category"), "category"),
          roles("teamRoles", l("Zuständige Rollen", "Responsible roles")),
          { key: "questions", type: "stringList", default: [], maxItems: 5, maxLength: 45, label: l("Formularfragen (max. 5)", "Form questions (max 5)") },
        ],
      },
    ],
  },
  {
    id: "applications", category: "support", icon: "ClipboardList", defaultEnabled: false, publishable: true,
    name: l("Bewerbungen", "Applications"), description: l("Formulare mit Prüfung durch das Team", "Forms reviewed by the team"),
    fields: [
      chan("panelChannel", l("Panel-Kanal", "Panel channel"), "text"),
      str("panelTitle", l("Panel-Titel", "Panel title"), "Bewerbungen", 256),
      str("panelDescription", l("Panel-Text", "Panel text"), "Wähle eine Stelle und bewirb dich.", 2000, { multiline: true }),
      {
        key: "forms", type: "list", maxItems: 20, itemLabel: l("Formular", "Form"), label: l("Bewerbungsarten", "Application types"),
        itemFields: [
          str("name", l("Name", "Name"), "Moderator", 80),
          { key: "questions", type: "stringList", default: ["Wie alt bist du?", "Warum möchtest du ins Team?"], maxItems: 15, maxLength: 45, label: l("Fragen (Mehrstufig ab 6)", "Questions (multi-step from 6)") },
          chan("reviewChannel", l("Prüfkanal", "Review channel"), "text"),
          roles("reviewRoles", l("Prüfer-Rollen", "Reviewer roles")),
          role("acceptRole", l("Rolle bei Annahme", "Role on accept")),
          num("cooldownDays", l("Cooldown", "Cooldown"), 7, 0, 365, { unit: l("Tage", "days") }),
          role("requiredRole", l("Benötigte Rolle", "Required role")),
        ],
      },
    ],
  },
  {
    id: "teamlists", category: "support", icon: "Users", defaultEnabled: false, publishable: true,
    name: l("Teamlisten", "Team lists"), description: l("Automatisch aktualisierte Teamübersicht", "Auto-updating team overview"),
    fields: [
      {
        key: "lists", type: "list", maxItems: 10, itemLabel: l("Liste", "List"), label: l("Teamlisten", "Team lists"),
        itemFields: [
          chan("channel", l("Kanal", "Channel"), "text"),
          str("title", l("Überschrift", "Heading"), "Unser Team", 256),
          { key: "roles", type: "roles", max: 25, label: l("Rollen (Reihenfolge = Anzeige)", "Roles (order = display)") },
          bool("hideEmpty", l("Leere Rollen ausblenden", "Hide empty roles"), true),
          str("bannerUrl", l("Banner-URL", "Banner URL"), "", 500),
        ],
      },
    ],
  },
  {
    id: "starboard", category: "community", icon: "Star", defaultEnabled: false,
    name: l("Sternenboard", "Starboard"), description: l("Beliebte Nachrichten hervorheben", "Highlight popular messages"),
    fields: [
      chan("channel", l("Starboard-Kanal", "Starboard channel"), "text"),
      num("threshold", l("Benötigte Reaktionen", "Required reactions"), 3, 1, 100),
      str("emoji", l("Emoji", "Emoji"), "⭐", 32),
      bool("selfStar", l("Eigene Nachrichten zählen", "Count self-stars"), false),
      chans("ignoredChannels", l("Ignorierte Kanäle", "Ignored channels"), "text"),
    ],
  },
  {
    id: "counting", category: "community", icon: "Hash", defaultEnabled: false,
    name: l("Counting", "Counting"), description: l("Zähl-Kanal", "Counting channel"),
    fields: [
      chan("channel", l("Zähl-Kanal", "Counting channel"), "text"),
      bool("resetOnFail", l("Bei Fehler zurücksetzen", "Reset on fail"), true),
      bool("noDoubleCount", l("Nicht zweimal hintereinander", "No double counting"), true),
    ],
  },
  {
    id: "afk", category: "community", icon: "Moon", defaultEnabled: false,
    name: l("AFK", "AFK"), description: l("AFK-Status mit automatischer Antwort", "AFK status with auto reply"),
    fields: [bool("changeNickname", l("[AFK] vor den Namen setzen", "Prefix nickname with [AFK]"), true)],
  },
  {
    id: "autoresponder", category: "tools", icon: "MessageSquareReply", defaultEnabled: false,
    name: l("Auto-Antworten", "Auto responses"), description: l("Antworten auf Schlüsselwörter, FAQ", "Keyword replies, FAQ"),
    fields: [
      {
        key: "responses", type: "list", maxItems: 100, itemLabel: l("Antwort", "Response"), label: l("Antworten", "Responses"),
        itemFields: [
          str("trigger", l("Auslöser", "Trigger"), "", 100),
          sel("match", l("Vergleich", "Match"), "contains", [["exact", l("Genau", "Exact")], ["contains", l("Enthält", "Contains")], ["startsWith", l("Beginnt mit", "Starts with")]]),
          str("response", l("Antwort", "Response"), "", 2000, { multiline: true }),
          num("cooldownSeconds", l("Cooldown", "Cooldown"), 30, 0, 3600, { unit: SECONDS }),
          chans("channels", l("Nur in Kanälen (leer = alle)", "Only in channels (empty = all)"), "text"),
        ],
      },
    ],
  },
  {
    id: "customcommands", category: "tools", icon: "Terminal", defaultEnabled: false,
    name: l("Custom Commands", "Custom commands"), description: l("Eigene Slash-Befehle ohne Code", "Own slash commands without code"),
    fields: [
      {
        key: "commands", type: "list", maxItems: 50, itemLabel: l("Befehl", "Command"), label: l("Befehle", "Commands"),
        itemFields: [
          str("name", l("Name (a-z, 0-9, -)", "Name (a-z, 0-9, -)"), "regeln", 32),
          str("description", l("Beschreibung", "Description"), "Eigener Befehl", 100),
          str("response", l("Antwort", "Response"), "", 2000, { multiline: true }),
          { key: "randomResponses", type: "stringList", default: [], maxItems: 20, maxLength: 2000, label: l("Zufällige Antworten (optional)", "Random responses (optional)") },
          bool("embed", l("Als Embed", "As embed"), true),
          bool("ephemeral", l("Nur für Nutzer sichtbar", "Only visible to user"), false),
          roles("requiredRoles", l("Benötigte Rollen", "Required roles")),
          chans("channels", l("Erlaubte Kanäle (leer = alle)", "Allowed channels (empty = all)"), "text"),
          role("addRole", l("Rolle hinzufügen", "Add role")),
          role("removeRole", l("Rolle entfernen", "Remove role")),
          num("cooldownSeconds", l("Cooldown", "Cooldown"), 5, 0, 86400, { unit: SECONDS }),
          str("buttonLabel", l("Link-Button-Text", "Link button label"), "", 80),
          str("buttonUrl", l("Link-Button-URL (https)", "Link button URL (https)"), "", 500),
        ],
      },
    ],
  },
  {
    id: "scheduled", category: "tools", icon: "CalendarClock", defaultEnabled: false,
    name: l("Geplante Nachrichten", "Scheduled messages"), description: l("Wiederkehrende Ankündigungen", "Recurring announcements"),
    fields: [
      {
        key: "messages", type: "list", maxItems: 25, itemLabel: l("Nachricht", "Message"), label: l("Nachrichten", "Messages"),
        itemFields: [
          bool("enabled", l("Aktiv", "Enabled"), true),
          chan("channel", l("Kanal", "Channel"), "text"),
          str("content", l("Inhalt", "Content"), "", 2000, { multiline: true }),
          bool("embed", l("Als Embed", "As embed"), true),
          num("intervalMinutes", l("Intervall", "Interval"), 1440, 30, 43200, { unit: MINUTES }),
        ],
      },
    ],
  },
  {
    id: "statchannels", category: "tools", icon: "BarChart3", defaultEnabled: false,
    name: l("Statistik-Kanäle", "Stat channels"), description: l("Kanalnamen mit Live-Zahlen", "Channel names with live counts"),
    fields: [
      {
        key: "channels", type: "list", maxItems: 10, itemLabel: l("Kanal", "Channel"), label: l("Statistik-Kanäle", "Stat channels"),
        itemFields: [
          chan("channel", l("Kanal", "Channel"), "any"),
          sel("stat", l("Wert", "Value"), "members", [["members", l("Mitglieder", "Members")], ["humans", l("Menschen", "Humans")], ["bots", l("Bots", "Bots")], ["boosts", l("Boosts", "Boosts")]]),
          str("template", l("Vorlage ({count})", "Template ({count})"), "👥 Mitglieder: {count}", 100),
        ],
      },
    ],
  },
  {
    id: "birthdays", category: "community", icon: "Cake", defaultEnabled: false,
    name: l("Geburtstage", "Birthdays"), description: l("Glückwünsche und Geburtstagsrolle", "Wishes and birthday role"),
    fields: [
      chan("channel", l("Kanal", "Channel"), "text"),
      role("role", l("Geburtstagsrolle (24h)", "Birthday role (24h)")),
      str("message", l("Nachricht", "Message"), "Alles Gute zum Geburtstag, {user}! 🎉", 1000, { multiline: true }),
    ],
  },
];

export const MODULE_MAP = new Map(MODULES.map((m) => [m.id, m]));
export const MODULE_IDS = MODULES.map((m) => m.id);

/** Geplante, noch nicht umgesetzte Module (ehrlich im Dashboard als "Bald" angezeigt). */
export const PLANNED_MODULES: { id: string; name: L10n; category: ModuleCategory }[] = [
  { id: "calls", name: l("Community Calls", "Community calls"), category: "voice" },
  { id: "automations", name: l("Automatisierungen", "Automations"), category: "tools" },
  { id: "invites", name: l("Invite-Tracking", "Invite tracking"), category: "community" },
  { id: "social", name: l("Twitch/YouTube", "Twitch/YouTube"), category: "tools" },
  { id: "economy", name: l("Community-Währung", "Community currency"), category: "community" },
];
