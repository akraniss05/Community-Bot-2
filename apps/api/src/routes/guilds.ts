import type { FastifyPluginAsync } from "fastify";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { audit, loadGuildModules, Prisma } from "@liverylab/database";
import {
  brandedFooter, collectReferences, MODULE_MAP, MODULES, moduleDefaults, PLANNED_MODULES, SERVER_TEMPLATES,
  validateEmbed, validateModuleConfig, type ModuleConfig,
} from "@liverylab/shared";
import { checkUrl, HttpError, noStore, requireApproved, requireGuild } from "../app";
import { guildIconUrl } from "../discord";

const page = z.object({ page: z.coerce.number().int().min(1).max(10_000).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) });
type P = { Params: { id: string } };

export const guildRoutes: FastifyPluginAsync = async (app) => {
  const { db, discord, bus } = app.deps;

  /** Server, die der Nutzer sehen darf. */
  app.get("/", async (req, reply) => {
    noStore(reply);
    const u = requireApproved(req);
    const guilds = await app.deps.access.userGuilds(u);
    const ids = guilds.map((g) => g.id);
    const known = await db.guild.findMany({ where: { id: { in: ids } }, include: { modules: { select: { module: true, enabled: true } } } });
    const knownMap = new Map(known.map((g) => [g.id, g]));
    const out = [];
    for (const g of guilds) {
      const k = knownMap.get(g.id);
      const level = await app.deps.access.level(u, g.id);
      if (level === "NONE") continue;
      const enabled = MODULES.filter((m) => m.alwaysOn || (k?.modules.find((x) => x.module === m.id)?.enabled ?? m.defaultEnabled)).length;
      const sec = k ? await db.securityEvent.count({ where: { guildId: g.id, resolved: false, createdAt: { gt: new Date(Date.now() - 86_400_000) } } }) : 0;
      out.push({
        id: g.id, name: g.name, icon: guildIconUrl(g), level,
        botPresent: !!k?.botPresent && !k.leftAt, suspended: k?.suspended ?? false, memberCount: k?.memberCount ?? null,
        enabledModules: k ? enabled : 0, openSecurityEvents: sec, setupDone: k?.setupDone ?? false,
      });
    }
    out.sort((a, b) => Number(b.botPresent) - Number(a.botPresent) || a.name.localeCompare(b.name));
    return { guilds: out, inviteUrl: `https://discord.com/oauth2/authorize?client_id=${app.deps.env.DISCORD_CLIENT_ID}&scope=bot%20applications.commands&permissions=1101927607414` };
  });

  app.get<P>("/:id", async (req) => {
    const { guild, level } = await requireGuild(req, req.params.id, "ANALYTICS");
    const mods = await loadGuildModules(db, guild.id);
    return {
      guild: { id: guild.id, name: guild.name, icon: guildIconUrl(guild), memberCount: guild.memberCount, setupDone: guild.setupDone, joinedAt: guild.joinedAt },
      level,
      modules: MODULES.map((m) => ({ id: m.id, enabled: mods.get(m.id)!.enabled })),
      planned: PLANNED_MODULES,
    };
  });

  /** Kanäle, Rollen und Bot-Rechte für Auswahlfelder. */
  app.get<P>("/:id/discord", async (req, reply) => {
    noStore(reply);
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const [channels, roles, botMember] = await Promise.all([discord.getChannels(guild.id), discord.getRoles(guild.id), discord.getMember(guild.id, app.deps.env.DISCORD_CLIENT_ID).catch(() => null)]);
    // Effektive Bot-Rechte aus Rollen (für Setup-Assistent)
    let perms = BigInt(roles.find((r) => r.id === guild.id)?.permissions ?? "0");
    for (const rid of botMember?.roles ?? []) perms |= BigInt(roles.find((r) => r.id === rid)?.permissions ?? "0");
    const NEED: Record<string, bigint> = { ManageRoles: 1n << 28n, ManageChannels: 1n << 4n, KickMembers: 1n << 1n, BanMembers: 1n << 2n, ModerateMembers: 1n << 40n, ManageMessages: 1n << 13n, ViewAuditLog: 1n << 7n, MoveMembers: 1n << 24n, SendMessages: 1n << 11n, EmbedLinks: 1n << 14n };
    const admin = (perms & 8n) === 8n;
    const missingPermissions = botMember ? Object.entries(NEED).filter(([, b]) => !admin && (perms & b) !== b).map(([k]) => k) : null;
    const botTop = Math.max(0, ...(botMember?.roles ?? []).map((rid) => roles.find((r) => r.id === rid)?.position ?? 0));
    return {
      missingPermissions, botTopRolePosition: botTop,
      channels: channels.map((c) => ({ id: c.id, name: c.name, type: c.type, parentId: c.parent_id ?? null, position: c.position })).sort((a, b) => a.position - b.position),
      roles: roles.filter((r) => r.id !== guild.id).map((r) => ({ id: r.id, name: r.name, color: r.color, position: r.position, managed: r.managed })).sort((a, b) => b.position - a.position),
    };
  });

  app.get<P>("/:id/modules", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const mods = await loadGuildModules(db, guild.id);
    return { modules: [...mods].map(([id, m]) => ({ id, ...m })) };
  });

  const updateBody = z.object({
    enabled: z.boolean().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
    version: z.number().int().min(0),
  });

  async function saveModule(guildId: string, moduleId: string, actor: string, enabled: boolean, config: ModuleConfig, expectedVersion: number | null, action: string) {
    const def = MODULE_MAP.get(moduleId)!;
    const result = await db.$transaction(async (tx) => {
      const cur = await tx.moduleConfig.findUnique({ where: { guildId_module: { guildId, module: moduleId } } });
      const curVersion = cur?.version ?? 0;
      if (expectedVersion !== null && expectedVersion !== curVersion) {
        throw new HttpError(409, "conflict", "Die Einstellungen wurden inzwischen von jemand anderem geändert.", {
          current: { enabled: cur?.enabled ?? def.defaultEnabled, config: cur?.config ?? moduleDefaults(moduleId), version: curVersion },
        });
      }
      const version = curVersion + 1;
      const en = def.alwaysOn ? true : enabled;
      const row = await tx.moduleConfig.upsert({
        where: { guildId_module: { guildId, module: moduleId } },
        create: { guildId, module: moduleId, enabled: en, config: config as Prisma.InputJsonValue, version, updatedBy: actor },
        update: { enabled: en, config: config as Prisma.InputJsonValue, version, updatedBy: actor },
      });
      await tx.configHistory.create({ data: { guildId, module: moduleId, version, enabled: en, config: config as Prisma.InputJsonValue, changedBy: actor } });
      return row;
    });
    await audit(db, { guildId, actorId: actor, action, target: moduleId, details: { version: result.version, enabled: result.enabled } });
    await bus.publishConfig({ type: "moduleUpdated", guildId, module: moduleId });
    return result;
  }

  app.put<{ Params: { id: string; module: string } }>("/:id/modules/:module", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const def = MODULE_MAP.get(req.params.module);
    if (!def) throw new HttpError(404, "unknown_module");
    const body = updateBody.parse(req.body);
    const current = (await loadGuildModules(db, guild.id)).get(def.id)!;
    const config = body.config ? validateModuleConfig(def.id, body.config) : current.config;
    // URL-Felder gegen SSRF prüfen
    for (const k of ["bannerUrl"]) if (typeof config[k] === "string" && config[k]) await checkUrl(config[k]);
    if (def.id === "customcommands") {
      for (const c of config.commands as { name: string; buttonUrl: string }[]) {
        if (!/^[a-z0-9_-]{1,32}$/.test(c.name)) throw new HttpError(400, "validation", `Ungültiger Befehlsname: ${c.name}`);
        if (c.buttonUrl) await checkUrl(c.buttonUrl, false);
      }
      const names = (config.commands as { name: string }[]).map((c) => c.name);
      if (new Set(names).size !== names.length) throw new HttpError(400, "validation", "Befehlsnamen müssen eindeutig sein");
    }
    // Warnung bei gelöschten Rollen/Kanälen (kein Abbruch)
    const refs = collectReferences(def.fields, config);
    let warnings: string[] = [];
    if (refs.roles.size || refs.channels.size) {
      try {
        const [ch, ro] = await Promise.all([discord.getChannels(guild.id), discord.getRoles(guild.id)]);
        const chIds = new Set(ch.map((c) => c.id)), roIds = new Set(ro.map((r) => r.id));
        warnings = [...[...refs.channels].filter((c) => !chIds.has(c)).map((c) => `Kanal ${c} existiert nicht mehr`), ...[...refs.roles].filter((r) => !roIds.has(r)).map((r) => `Rolle ${r} existiert nicht mehr`)];
      } catch { warnings = ["Discord-Prüfung nicht möglich"]; }
    }
    const row = await saveModule(guild.id, def.id, user.discordId, body.enabled ?? current.enabled, config, body.version, "module.update");
    return { id: def.id, enabled: row.enabled, config, version: row.version, warnings };
  });

  app.post<{ Params: { id: string; module: string } }>("/:id/modules/:module/reset", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const def = MODULE_MAP.get(req.params.module);
    if (!def) throw new HttpError(404, "unknown_module");
    const row = await saveModule(guild.id, def.id, user.discordId, def.defaultEnabled, moduleDefaults(def.id), null, "module.reset");
    return { id: def.id, enabled: row.enabled, config: row.config, version: row.version };
  });

  app.get<{ Params: { id: string; module: string } }>("/:id/modules/:module/history", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MANAGER");
    const rows = await db.configHistory.findMany({ where: { guildId: guild.id, module: req.params.module }, orderBy: { version: "desc" }, take: 30 });
    return { history: rows.map((r) => ({ version: r.version, enabled: r.enabled, changedBy: r.changedBy, createdAt: r.createdAt })) };
  });

  app.post<{ Params: { id: string; module: string; version: string } }>("/:id/modules/:module/restore/:version", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const def = MODULE_MAP.get(req.params.module);
    if (!def) throw new HttpError(404, "unknown_module");
    const h = await db.configHistory.findFirst({ where: { guildId: guild.id, module: def.id, version: Number(req.params.version) } });
    if (!h) throw new HttpError(404, "not_found");
    const cfg = validateModuleConfig(def.id, h.config);
    const row = await saveModule(guild.id, def.id, user.discordId, h.enabled, cfg, null, "module.restore");
    return { id: def.id, enabled: row.enabled, config: cfg, version: row.version };
  });

  app.post<{ Params: { id: string; module: string } }>("/:id/modules/:module/publish", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const def = MODULE_MAP.get(req.params.module);
    if (!def?.publishable) throw new HttpError(400, "not_publishable");
    const body = z.object({ index: z.number().int().min(0).max(50).optional() }).parse(req.body ?? {});
    const r = await bus.action({ type: "publishPanel", guildId: guild.id, module: def.id, index: body.index, requestedBy: user.discordId, requestId: randomUUID() });
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: "panel.publish", target: def.id, details: r });
    if (!r.ok) throw new HttpError(502, "bot_action_failed", r.error ?? "Fehlgeschlagen");
    return r;
  });

  // ---------- Export / Import / Vorlagen ----------
  app.get<P>("/:id/export", async (req, reply) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const mods = await loadGuildModules(db, guild.id);
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: "config.export" });
    reply.header("Content-Disposition", `attachment; filename="liverylab-${guild.id}.json"`);
    return { format: "liverylab-config", version: 1, exportedAt: new Date().toISOString(), guildId: guild.id, modules: Object.fromEntries([...mods].map(([k, v]) => [k, { enabled: v.enabled, config: v.config }])) };
  });

  function diffPreview(current: Map<string, { enabled: boolean; config: ModuleConfig }>, incoming: Record<string, { enabled: boolean; config: ModuleConfig }>) {
    const changes: { module: string; enabledBefore: boolean; enabledAfter: boolean; changedFields: string[] }[] = [];
    for (const [id, next] of Object.entries(incoming)) {
      const cur = current.get(id);
      if (!cur) continue;
      const changedFields = Object.keys(next.config).filter((k) => JSON.stringify(next.config[k]) !== JSON.stringify(cur.config[k]));
      if (changedFields.length || cur.enabled !== next.enabled) changes.push({ module: id, enabledBefore: cur.enabled, enabledAfter: next.enabled, changedFields });
    }
    return changes;
  }

  const importBody = z.object({
    modules: z.record(z.string(), z.object({ enabled: z.boolean(), config: z.record(z.string(), z.unknown()) })),
    dryRun: z.boolean().default(true),
    confirm: z.literal("IMPORT").optional(),
  });

  app.post<P>("/:id/import", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const body = importBody.parse(req.body);
    const validated: Record<string, { enabled: boolean; config: ModuleConfig }> = {};
    for (const [id, m] of Object.entries(body.modules)) {
      if (!MODULE_MAP.has(id)) continue;
      validated[id] = { enabled: m.enabled, config: validateModuleConfig(id, m.config) };
    }
    const current = await loadGuildModules(db, guild.id);
    const changes = diffPreview(current, validated);
    if (body.dryRun) return { dryRun: true, changes };
    if (body.confirm !== "IMPORT") throw new HttpError(400, "confirm_required", "Bestätigung erforderlich");
    for (const c of changes) await saveModule(guild.id, c.module, user.discordId, validated[c.module]!.enabled, validated[c.module]!.config, null, "config.import");
    return { dryRun: false, applied: changes.length, changes };
  });

  app.get("/templates/list", async () => ({ templates: SERVER_TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.description, modules: Object.keys(t.modules) })) }));

  app.post<{ Params: { id: string; template: string } }>("/:id/templates/:template", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const tpl = SERVER_TEMPLATES.find((t) => t.id === req.params.template);
    if (!tpl) throw new HttpError(404, "unknown_template");
    const body = z.object({ dryRun: z.boolean().default(true), confirm: z.literal("APPLY").optional() }).parse(req.body ?? {});
    const current = await loadGuildModules(db, guild.id);
    const incoming: Record<string, { enabled: boolean; config: ModuleConfig }> = {};
    for (const [id, m] of Object.entries(tpl.modules)) {
      const cur = current.get(id)!;
      incoming[id] = { enabled: m.enabled, config: validateModuleConfig(id, { ...cur.config, ...(m.config ?? {}) }) };
    }
    const changes = diffPreview(current, incoming);
    if (body.dryRun) return { dryRun: true, template: tpl.id, changes };
    if (body.confirm !== "APPLY") throw new HttpError(400, "confirm_required", "Bestätigung erforderlich");
    for (const c of changes) await saveModule(guild.id, c.module, user.discordId, incoming[c.module]!.enabled, incoming[c.module]!.config, null, `template.${tpl.id}`);
    await db.guild.update({ where: { id: guild.id }, data: { setupDone: true } });
    return { dryRun: false, applied: changes.length, changes };
  });

  app.post<P>("/:id/setup-complete", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    await db.guild.update({ where: { id: guild.id }, data: { setupDone: true } });
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: "setup.complete" });
    return { ok: true };
  });

  // ---------- Moderation ----------
  app.get<P>("/:id/cases", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const q = page.extend({ userId: z.string().regex(/^\d{17,20}$/).optional(), type: z.string().max(20).optional() }).parse(req.query);
    const where = { guildId: guild.id, ...(q.userId ? { userId: q.userId } : {}), ...(q.type ? { type: q.type } : {}) };
    const [items, total] = await Promise.all([
      db.modCase.findMany({ where, orderBy: { caseNumber: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit, include: { appeals: true } }),
      db.modCase.count({ where }),
    ]);
    return { items, total };
  });

  app.patch<{ Params: { id: string; case: string } }>("/:id/cases/:case", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MODERATOR");
    const body = z.object({ reason: z.string().max(1000).optional(), active: z.boolean().optional(), evidence: z.array(z.string().url().max(500)).max(10).optional() }).parse(req.body);
    for (const e of body.evidence ?? []) await checkUrl(e, false);
    const c = await db.modCase.update({ where: { guildId_caseNumber: { guildId: guild.id, caseNumber: Number(req.params.case) } }, data: body }).catch(() => null);
    if (!c) throw new HttpError(404, "not_found");
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: "case.update", target: String(c.caseNumber), details: body });
    return c;
  });

  app.get<P>("/:id/moderators", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const rows = await db.modCase.groupBy({ by: ["moderatorId", "type"], where: { guildId: guild.id, automatic: false }, _count: true });
    return { stats: rows.map((r) => ({ moderatorId: r.moderatorId, type: r.type, count: r._count })) };
  });

  app.get<P>("/:id/appeals", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    return { items: await db.appeal.findMany({ where: { guildId: guild.id }, orderBy: { createdAt: "desc" }, take: 100, include: { modCase: true } }) };
  });

  // ---------- Tickets ----------
  app.get<P>("/:id/tickets", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const q = page.extend({ status: z.enum(["open", "closed"]).optional(), category: z.string().max(80).optional(), claimedBy: z.string().max(20).optional(), priority: z.string().max(20).optional() }).parse(req.query);
    const where = { guildId: guild.id, ...(q.status ? { status: q.status } : {}), ...(q.category ? { category: q.category } : {}), ...(q.claimedBy ? { claimedBy: q.claimedBy } : {}), ...(q.priority ? { priority: q.priority } : {}) };
    const [items, total] = await Promise.all([
      db.ticket.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit, omit: { transcript: true } }),
      db.ticket.count({ where }),
    ]);
    const closed = await db.ticket.findMany({ where: { guildId: guild.id, firstResponseAt: { not: null } }, select: { createdAt: true, firstResponseAt: true, rating: true }, take: 1000, orderBy: { createdAt: "desc" } });
    const avgResponseSec = closed.length ? Math.round(closed.reduce((s, t) => s + (t.firstResponseAt!.getTime() - t.createdAt.getTime()) / 1000, 0) / closed.length) : null;
    const rated = closed.filter((t) => t.rating);
    return { items, total, stats: { avgResponseSec, avgRating: rated.length ? rated.reduce((s, t) => s + t.rating!, 0) / rated.length : null } };
  });

  app.get<{ Params: { id: string; ticket: string } }>("/:id/tickets/:ticket/transcript", async (req, reply) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const t = await db.ticket.findUnique({ where: { guildId_number: { guildId: guild.id, number: Number(req.params.ticket) } } });
    if (!t?.transcript) throw new HttpError(404, "not_found");
    reply.header("Content-Type", "text/plain; charset=utf-8");
    return t.transcript;
  });

  // ---------- Sicherheit ----------
  app.get<P>("/:id/security", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const [events, quarantine, status] = await Promise.all([
      db.securityEvent.findMany({ where: { guildId: guild.id }, orderBy: { createdAt: "desc" }, take: 100 }),
      db.quarantine.findMany({ where: { guildId: guild.id, releasedAt: null }, orderBy: { createdAt: "desc" } }),
      bus.botStatus(),
    ]);
    const raids = (status?.raids as string[] | undefined) ?? [];
    return { events, quarantine, raidActive: raids.includes(guild.id) };
  });

  app.post<{ Params: { id: string; event: string } }>("/:id/security/events/:event", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MODERATOR");
    const body = z.object({ resolved: z.boolean().optional(), falsePositive: z.boolean().optional() }).parse(req.body);
    const r = await db.securityEvent.updateMany({ where: { id: req.params.event, guildId: guild.id }, data: body });
    if (!r.count) throw new HttpError(404, "not_found");
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: "security.event", target: req.params.event, details: body });
    return { ok: true };
  });

  app.post<{ Params: { id: string; user: string } }>("/:id/security/release/:user", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MODERATOR");
    if (!/^\d{17,20}$/.test(req.params.user)) throw new HttpError(400, "invalid");
    const r = await bus.action({ type: "releaseMember", guildId: guild.id, userId: req.params.user, requestedBy: user.discordId, requestId: randomUUID() });
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: "security.release", target: req.params.user, details: r });
    if (!r.ok) throw new HttpError(502, "bot_action_failed", r.error);
    return r;
  });

  app.post<P>("/:id/security/end-raid", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const r = await bus.action({ type: "endRaid", guildId: guild.id, requestedBy: user.discordId, requestId: randomUUID() });
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: "security.endRaid", details: r });
    if (!r.ok) throw new HttpError(502, "bot_action_failed", r.error);
    return r;
  });

  // ---------- Analytics ----------
  app.get<P>("/:id/analytics", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "ANALYTICS");
    const q = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }).parse(req.query);
    const since = new Date(Date.now() - q.days * 86_400_000).toISOString().slice(0, 10);
    const [daily, heat, openTickets, cases] = await Promise.all([
      db.statDaily.findMany({ where: { guildId: guild.id, date: { gte: since } }, orderBy: { date: "asc" } }),
      db.statHourly.findMany({ where: { guildId: guild.id } }),
      db.ticket.count({ where: { guildId: guild.id, status: "open" } }),
      db.modCase.count({ where: { guildId: guild.id, createdAt: { gte: new Date(since) } } }),
    ]);
    const sum = (k: keyof (typeof daily)[number]) => daily.reduce((s, d) => s + (d[k] as number), 0);
    return {
      daily, heatmap: heat.map((h) => ({ weekday: h.weekday, hour: h.hour, messages: h.messages })),
      totals: { joins: sum("joins"), leaves: sum("leaves"), messages: sum("messages"), voiceMinutes: sum("voiceMinutes"), verifications: sum("verifications"), securityEvents: sum("securityEvents"), boosts: sum("boosts"), cases, openTickets, memberCount: guild.memberCount },
    };
  });

  app.get<P>("/:id/logs", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const q = page.extend({ event: z.string().max(40).optional(), q: z.string().max(100).optional() }).parse(req.query);
    const where = { guildId: guild.id, ...(q.event ? { event: q.event } : {}), ...(q.q ? { summary: { contains: q.q, mode: "insensitive" as const } } : {}) };
    const [items, total] = await Promise.all([db.logEntry.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }), db.logEntry.count({ where })]);
    return { items, total };
  });

  app.get<P>("/:id/audit", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MANAGER");
    const q = page.parse(req.query);
    const [items, total] = await Promise.all([db.auditLog.findMany({ where: { guildId: guild.id }, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }), db.auditLog.count({ where: { guildId: guild.id } })]);
    return { items, total };
  });

  // ---------- Mitglieder ----------
  app.get<P>("/:id/members", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const q = z.object({ q: z.string().min(1).max(100) }).parse(req.query);
    const members = await discord.searchMembers(guild.id, q.q, 25);
    const ids = members.map((m) => m.user!.id);
    const [xp, cases, verified] = await Promise.all([
      db.memberXp.findMany({ where: { guildId: guild.id, userId: { in: ids } } }),
      db.modCase.groupBy({ by: ["userId"], where: { guildId: guild.id, userId: { in: ids } }, _count: true }),
      db.quarantine.findMany({ where: { guildId: guild.id, userId: { in: ids }, releasedAt: null } }),
    ]);
    return {
      members: members.map((m) => ({
        id: m.user!.id, username: m.user!.username, displayName: m.nick ?? m.user!.global_name ?? m.user!.username, roles: m.roles, joinedAt: m.joined_at,
        xp: xp.find((x) => x.userId === m.user!.id)?.xp ?? 0, cases: cases.find((c) => c.userId === m.user!.id)?._count ?? 0,
        quarantined: verified.some((v) => v.userId === m.user!.id),
      })),
    };
  });

  // ---------- Community ----------
  app.get<P>("/:id/giveaways", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const items = await db.giveaway.findMany({ where: { guildId: guild.id }, orderBy: { createdAt: "desc" }, take: 50, include: { _count: { select: { entries: true } } } });
    return { items };
  });

  app.post<P>("/:id/giveaways", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const b = z.object({
      channelId: z.string().regex(/^\d{17,20}$/), prize: z.string().min(1).max(200), description: z.string().max(1000).optional(),
      winnerCount: z.number().int().min(1).max(50), durationMinutes: z.number().int().min(1).max(60 * 24 * 60),
      requiredRoles: z.array(z.string().regex(/^\d{17,20}$/)).max(10).default([]), excludedRoles: z.array(z.string().regex(/^\d{17,20}$/)).max(10).default([]),
      minLevel: z.number().int().min(0).max(1000).default(0), minMemberDays: z.number().int().min(0).max(3650).default(0),
    }).parse(req.body);
    const g = await db.giveaway.create({ data: { guildId: guild.id, channelId: b.channelId, prize: b.prize, description: b.description, winnerCount: b.winnerCount, hostId: user.discordId, endsAt: new Date(Date.now() + b.durationMinutes * 60_000), requiredRoles: b.requiredRoles, excludedRoles: b.excludedRoles, minLevel: b.minLevel, minMemberDays: b.minMemberDays } });
    const r = await bus.action({ type: "createGiveaway", guildId: guild.id, giveawayId: g.id, requestedBy: user.discordId, requestId: randomUUID() });
    if (!r.ok) { await db.giveaway.delete({ where: { id: g.id } }); throw new HttpError(502, "bot_action_failed", r.error); }
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: "giveaway.create", target: g.id });
    return g;
  });

  app.post<{ Params: { id: string; gid: string; op: string } }>("/:id/giveaways/:gid/:op", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const op = req.params.op;
    const g = await db.giveaway.findFirst({ where: { id: req.params.gid, guildId: guild.id } });
    if (!g) throw new HttpError(404, "not_found");
    if (op === "pause" || op === "resume") {
      await db.giveaway.update({ where: { id: g.id }, data: { paused: op === "pause" } });
      return { ok: true };
    }
    if (op !== "end" && op !== "reroll") throw new HttpError(400, "invalid_op");
    const r = await bus.action({ type: "endGiveaway", guildId: guild.id, giveawayId: g.id, reroll: op === "reroll", requestedBy: user.discordId, requestId: randomUUID() });
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: `giveaway.${op}`, target: g.id, details: r });
    if (!r.ok) throw new HttpError(502, "bot_action_failed", r.error);
    return r;
  });

  app.get<P>("/:id/suggestions", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const q = page.extend({ status: z.string().max(20).optional() }).parse(req.query);
    const where = { guildId: guild.id, ...(q.status ? { status: q.status } : {}) };
    const [items, total] = await Promise.all([db.suggestion.findMany({ where, orderBy: { number: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }), db.suggestion.count({ where })]);
    return { items, total };
  });

  app.get<P>("/:id/applications", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "MODERATOR");
    const q = page.extend({ status: z.string().max(20).optional() }).parse(req.query);
    const where = { guildId: guild.id, ...(q.status ? { status: q.status } : {}) };
    const [items, total] = await Promise.all([db.application.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }), db.application.count({ where })]);
    return { items, total };
  });

  app.get<P>("/:id/leaderboard", async (req) => {
    const { guild } = await requireGuild(req, req.params.id, "ANALYTICS");
    const items = await db.memberXp.findMany({ where: { guildId: guild.id }, orderBy: { xp: "desc" }, take: 100 });
    return { items };
  });

  // ---------- Embed Builder ----------
  const embedSchema = z.object({
    title: z.string().max(256).optional(), description: z.string().max(4096).optional(), url: z.string().url().max(500).optional().or(z.literal("")),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), thumbnail: z.string().max(500).optional(), image: z.string().max(500).optional(),
    author: z.string().max(256).optional(), footer: z.string().max(1900).optional(), timestamp: z.boolean().optional(),
    fields: z.array(z.object({ name: z.string().min(1).max(256), value: z.string().min(1).max(1024), inline: z.boolean().default(false) })).max(25).default([]),
    buttons: z.array(z.object({ label: z.string().min(1).max(80), url: z.string().url().max(500) })).max(5).default([]),
    content: z.string().max(2000).optional(),
  });

  app.post<P>("/:id/embed/send", async (req) => {
    const { guild, user } = await requireGuild(req, req.params.id, "MANAGER");
    const body = z.object({ channelId: z.string().regex(/^\d{17,20}$/), embed: embedSchema }).parse(req.body);
    const e = body.embed;
    for (const u of [e.thumbnail, e.image, e.url, ...e.buttons.map((b) => b.url)]) if (u) await checkUrl(u);
    const errs = validateEmbed({ title: e.title, description: e.description, fields: e.fields, footer: { text: brandedFooter(e.footer) }, author: e.author ? { name: e.author } : null });
    if (errs.length) throw new HttpError(400, "embed_invalid", errs.join(", "));
    const r = await bus.action({ type: "sendEmbed", guildId: guild.id, channelId: body.channelId, embed: e, requestedBy: user.discordId, requestId: randomUUID() });
    await audit(db, { guildId: guild.id, actorId: user.discordId, action: "embed.send", target: body.channelId });
    if (!r.ok) throw new HttpError(502, "bot_action_failed", r.error);
    return r;
  });
};
