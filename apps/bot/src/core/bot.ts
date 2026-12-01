import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChatInputCommandInteraction, Client, ComponentType, EmbedBuilder,
  Events, GuildMember, MessageFlags, PermissionFlagsBits, type ButtonInteraction, type ClientEvents, type Guild,
  type GuildTextBasedChannel, type Interaction, type MessageCreateOptions, type ModalSubmitInteraction,
  type RESTPostAPIChatInputApplicationCommandsJSONBody, type StringSelectMenuInteraction, type UserSelectMenuInteraction,
  type AnySelectMenuInteraction,
} from "discord.js";
import type { DB } from "@liverylab/database";
import { brandedFooter, hexToInt, MODULE_MAP, t, type I18nKey, type Locale, type ModuleConfig } from "@liverylab/shared";
import type { BotEnv } from "../env";
import { ConfigCache } from "./config";
import { Stats } from "./stats";
import { log } from "./logger";

export type Reply = ChatInputCommandInteraction | ButtonInteraction | ModalSubmitInteraction | AnySelectMenuInteraction;
type CommandHandler = (i: ChatInputCommandInteraction) => Promise<unknown>;
type ComponentHandler = (i: ButtonInteraction | StringSelectMenuInteraction | UserSelectMenuInteraction | AnySelectMenuInteraction, args: string[]) => Promise<unknown>;
type ModalHandler = (i: ModalSubmitInteraction, args: string[]) => Promise<unknown>;
type Publisher = (guild: Guild, cfg: ModuleConfig, index?: number) => Promise<string>;

interface CommandDef { json: RESTPostAPIChatInputApplicationCommandsJSONBody; module: string | null; handler: CommandHandler }

/** Zentrale Bot-Instanz: Registry für Befehle, Komponenten, Modals, Jobs und Panels. */
export class Bot {
  readonly commands = new Map<string, CommandDef>();
  private components = new Map<string, { module: string | null; handler: ComponentHandler }>();
  private modals = new Map<string, { module: string | null; handler: ModalHandler }>();
  readonly publishers = new Map<string, Publisher>();
  private timers: NodeJS.Timeout[] = [];
  readonly config: ConfigCache;
  readonly stats: Stats;
  readonly startedAt = Date.now();
  /** Optionaler Hook für Custom Commands (Gilden-Befehle). */
  guildCommandHandler: ((i: ChatInputCommandInteraction) => Promise<boolean>) | null = null;

  constructor(readonly client: Client, readonly db: DB, readonly env: BotEnv) {
    this.config = new ConfigCache(db);
    this.stats = new Stats(db);
    client.on(Events.InteractionCreate, (i) => void this.route(i));
  }

  // ---------- Registrierung ----------
  command(json: RESTPostAPIChatInputApplicationCommandsJSONBody, module: string | null, handler: CommandHandler) {
    this.commands.set(json.name, { json, module, handler });
  }
  component(prefix: string, module: string | null, handler: ComponentHandler) { this.components.set(prefix, { module, handler }); }
  modal(prefix: string, module: string | null, handler: ModalHandler) { this.modals.set(prefix, { module, handler }); }
  publisher(module: string, fn: Publisher) { this.publishers.set(module, fn); }

  /** Event-Listener mit Fehlerschutz. */
  on<E extends keyof ClientEvents>(event: E, fn: (...args: ClientEvents[E]) => Promise<unknown> | unknown) {
    this.client.on(event, (...args) => {
      Promise.resolve().then(() => fn(...args)).catch((e) => log.error(`Event ${String(event)} fehlgeschlagen`, e));
    });
  }

  every(ms: number, name: string, fn: () => Promise<unknown>) {
    let running = false;
    const tick = async () => {
      if (running || !this.client.isReady()) return;
      running = true;
      try { await fn(); } catch (e) { log.error(`Job ${name} fehlgeschlagen`, e); } finally { running = false; }
    };
    this.timers.push(setInterval(() => void tick(), ms));
  }

  stop() { this.timers.forEach(clearInterval); this.timers = []; }

  // ---------- Konfiguration ----------
  async mod(guildId: string, module: string): Promise<ModuleConfig | null> {
    const g = await this.config.get(guildId);
    if (g.suspended) return null;
    const m = g.modules.get(module);
    return m?.enabled ? m.config : null;
  }
  async locale(guildId: string | null): Promise<Locale> {
    if (!guildId) return "de";
    const g = await this.config.get(guildId);
    return (g.modules.get("general")?.config.language as Locale) ?? "de";
  }
  async tr(guildId: string | null, key: I18nKey, vars: Record<string, string | number> = {}) {
    return t(await this.locale(guildId), key, vars);
  }

  // ---------- Embeds ----------
  async embed(guildId: string | null, opts: { title?: string; description?: string; color?: string | number; footer?: string } = {}) {
    let color: number = typeof opts.color === "number" ? opts.color : hexToInt(opts.color ?? "#8B5CF6");
    if (opts.color === undefined && guildId) {
      const g = await this.config.get(guildId);
      color = hexToInt((g.modules.get("general")?.config.embedColor as string) ?? "#8B5CF6");
    }
    const e = new EmbedBuilder().setColor(color).setFooter({ text: brandedFooter(opts.footer) });
    if (opts.title) e.setTitle(opts.title.slice(0, 256));
    if (opts.description) e.setDescription(opts.description.slice(0, 4096));
    return e;
  }

  async reply(i: Reply, text: string, kind: "ok" | "error" | "info" = "info", ephemeral = true) {
    const color = kind === "ok" ? "#22C55E" : kind === "error" ? "#EF4444" : undefined;
    const e = await this.embed(i.guildId, { description: text, color });
    const payload = { embeds: [e], flags: ephemeral ? MessageFlags.Ephemeral : undefined } as const;
    if (i.deferred || i.replied) return i.followUp(payload).catch(() => undefined);
    return i.reply(payload).catch(() => undefined);
  }

  /** Sende an Kanal-ID, falls vorhanden und Bot Rechte hat. */
  async send(guild: Guild, channelId: string | null | undefined, payload: MessageCreateOptions) {
    if (!channelId) return null;
    const ch = guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null));
    if (!ch || !ch.isTextBased()) return null;
    const me = guild.members.me;
    const perms = me ? ch.permissionsFor(me) : null;
    if (!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) return null;
    return (ch as GuildTextBasedChannel).send({ allowedMentions: { parse: ["users"] }, ...payload }).catch((e) => { log.warn(`Senden in ${channelId} fehlgeschlagen: ${e.message}`); return null; });
  }

  /** Bestätigungsdialog mit Buttons. true = bestätigt. */
  async confirm(i: ChatInputCommandInteraction, text: string): Promise<boolean> {
    const loc = await this.locale(i.guildId);
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("confirm:yes").setLabel(t(loc, "confirm.yes")).setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId("confirm:no").setLabel(t(loc, "confirm.no")).setStyle(ButtonStyle.Secondary),
    );
    const e = await this.embed(i.guildId, { title: t(loc, "confirm.title"), description: text, color: "#F59E0B" });
    const msg = await i.reply({ embeds: [e], components: [row], flags: MessageFlags.Ephemeral, withResponse: true });
    try {
      const btn = await msg.resource!.message!.awaitMessageComponent({ componentType: ComponentType.Button, time: 30_000, filter: (b) => b.user.id === i.user.id });
      await btn.deferUpdate();
      const ok = btn.customId === "confirm:yes";
      if (!ok) await i.editReply({ embeds: [await this.embed(i.guildId, { description: t(loc, "confirm.cancelled") })], components: [] });
      return ok;
    } catch {
      await i.editReply({ embeds: [await this.embed(i.guildId, { description: t(loc, "confirm.expired") })], components: [] }).catch(() => undefined);
      return false;
    }
  }

  // ---------- Routing ----------
  private async route(i: Interaction) {
    try {
      if (!i.inGuild()) {
        // Ausnahme: Einspruch-Buttons in DMs
        if (i.isButton() && i.customId.startsWith("appeal:")) return await this.components.get("appeal")?.handler(i, i.customId.split(":").slice(1));
        if (i.isModalSubmit() && i.customId.startsWith("appealm:")) return await this.modals.get("appealm")?.handler(i, i.customId.split(":").slice(1));
        if (i.isButton() && i.customId.startsWith("trate:")) return; // Ticket-Bewertung: eigener Listener
        if (i.isRepliable()) await i.reply({ content: "Dieser Bot funktioniert nur auf Servern.", flags: MessageFlags.Ephemeral });
        return;
      }
      const gcfg = await this.config.get(i.guildId);
      if (gcfg.suspended) {
        if (i.isRepliable()) await i.reply({ content: "Dieser Server ist für den LiveryLab Community Bot gesperrt.", flags: MessageFlags.Ephemeral });
        return;
      }
      if (i.isChatInputCommand()) {
        const def = this.commands.get(i.commandName);
        if (!def) {
          if (this.guildCommandHandler && (await this.guildCommandHandler(i))) return;
          return;
        }
        if (def.module && !gcfg.modules.get(def.module)?.enabled) {
          return this.reply(i, await this.tr(i.guildId, "error.moduleDisabled", { module: MODULE_MAP.get(def.module)?.name.de ?? def.module }), "error");
        }
        await def.handler(i);
        this.stats.command(i.guildId!, i.commandName, i.user.id);
        return;
      }
      if (i.isButton() || i.isAnySelectMenu()) {
        const [prefix, ...args] = i.customId.split(":");
        const c = this.components.get(prefix!);
        if (!c) return;
        if (c.module && !gcfg.modules.get(c.module)?.enabled) return this.reply(i, await this.tr(i.guildId, "error.moduleDisabled", { module: c.module }), "error");
        return await c.handler(i, args);
      }
      if (i.isModalSubmit()) {
        const [prefix, ...args] = i.customId.split(":");
        const m = this.modals.get(prefix!);
        if (!m) return;
        if (m.module && !gcfg.modules.get(m.module)?.enabled) return this.reply(i, await this.tr(i.guildId, "error.moduleDisabled", { module: m.module }), "error");
        return await m.handler(i, args);
      }
    } catch (e) {
      log.error("Interaktion fehlgeschlagen", e);
      if (i.isRepliable()) await this.reply(i as Reply, await this.tr(i.guildId, "error.generic"), "error");
    }
  }
}

// ---------- Rechte-Helfer ----------
/** Prüft Rollenhierarchie für Moderationsaktionen. */
export function hierarchyOk(actor: GuildMember, target: GuildMember): boolean {
  if (target.id === target.guild.ownerId) return false;
  const me = target.guild.members.me;
  if (!me || me.roles.highest.comparePositionTo(target.roles.highest) <= 0) return false;
  if (actor.id === actor.guild.ownerId) return true;
  return actor.roles.highest.comparePositionTo(target.roles.highest) > 0;
}

export function botCanManageRole(guild: Guild, roleId: string): boolean {
  const role = guild.roles.cache.get(roleId);
  const me = guild.members.me;
  if (!role || !me || role.managed || role.id === guild.id) return false;
  return me.permissions.has(PermissionFlagsBits.ManageRoles) && me.roles.highest.comparePositionTo(role) > 0;
}

/** Rollen sicher hinzufügen/entfernen (nur verwaltbare, existierende). */
export async function safeRoles(member: GuildMember, add: (string | null | undefined)[], remove: (string | null | undefined)[] = [], reason?: string) {
  const a = add.filter((r): r is string => !!r && botCanManageRole(member.guild, r) && !member.roles.cache.has(r));
  const rm = remove.filter((r): r is string => !!r && botCanManageRole(member.guild, r) && member.roles.cache.has(r));
  if (a.length) await member.roles.add(a, reason).catch((e) => log.warn(`Rollen hinzufügen fehlgeschlagen: ${e.message}`));
  if (rm.length) await member.roles.remove(rm, reason).catch((e) => log.warn(`Rollen entfernen fehlgeschlagen: ${e.message}`));
  return { added: a, removed: rm };
}

/** Moderationsrecht: Discord-Recht ODER konfigurierte Mod-Rolle. */
export function hasModAccess(member: GuildMember, perm: bigint, modRoles: string[] = []) {
  return member.permissions.has(perm) || member.permissions.has(PermissionFlagsBits.Administrator) || member.roles.cache.some((r) => modRoles.includes(r.id));
}
