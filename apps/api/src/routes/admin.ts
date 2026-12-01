import type { FastifyPluginAsync } from "fastify";
import { randomUUID } from "node:crypto";
import os from "node:os";
import { z } from "zod";
import { audit, loadGuildModules, Prisma } from "@liverylab/database";
import { canAssignGlobalRole, globalRank, type GlobalRole } from "@liverylab/shared";
import { HttpError, noStore, requireGlobal } from "../app";
import { createBackup, listBackups, readBackup, restoreBackup } from "../backup";

const page = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25) });

export const adminRoutes: FastifyPluginAsync = async (app) => {
  const { db, bus, env, key } = app.deps;
  app.addHook("onSend", async (_req, reply) => { noStore(reply); });

  app.get("/overview", async (req) => {
    requireGlobal(req, "SUPPORT");
    const [guilds, members, users, pending, banned, errors24h, enabledModules, dbOk, redisOk, bot] = await Promise.all([
      db.guild.count({ where: { botPresent: true } }),
      db.guild.aggregate({ _sum: { memberCount: true }, where: { botPresent: true } }),
      db.user.count(),
      db.user.count({ where: { status: "PENDING" } }),
      db.user.count({ where: { status: { in: ["BANNED", "SUSPENDED"] } } }),
      db.auditLog.count({ where: { action: { startsWith: "error" }, createdAt: { gt: new Date(Date.now() - 86_400_000) } } }),
      db.moduleConfig.groupBy({ by: ["module"], where: { enabled: true }, _count: true }),
      db.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      bus.ping(),
      bus.botStatus(),
    ]);
    const mem = process.memoryUsage();
    return {
      guilds, members: members._sum.memberCount ?? 0, users, pending, banned, errors24h,
      modules: enabledModules.map((m) => ({ module: m.module, guilds: m._count })),
      api: { uptimeSec: Math.round(process.uptime()), rssMb: Math.round(mem.rss / 1e6), heapMb: Math.round(mem.heapUsed / 1e6), load: os.loadavg()[0], cpus: os.cpus().length },
      database: dbOk, redis: redisOk, bot,
    };
  });

  // ---------- Benutzer ----------
  app.get("/users", async (req) => {
    requireGlobal(req, "SUPPORT");
    const q = page.extend({ status: z.enum(["PENDING", "APPROVED", "REJECTED", "SUSPENDED", "BANNED"]).optional(), q: z.string().max(100).optional() }).parse(req.query);
    const where: Prisma.UserWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.q ? { OR: [{ username: { contains: q.q, mode: "insensitive" } }, { discordId: q.q }] } : {}),
    };
    const [items, total] = await Promise.all([
      db.user.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit, omit: { accessTokenEnc: true, refreshTokenEnc: true } }),
      db.user.count({ where }),
    ]);
    return { items, total };
  });

  app.patch<{ Params: { id: string } }>("/users/:id", async (req) => {
    const actor = requireGlobal(req, "ADMIN");
    const body = z.object({
      status: z.enum(["PENDING", "APPROVED", "REJECTED", "SUSPENDED", "BANNED"]).optional(),
      globalRole: z.enum(["SUPER_ADMIN", "ADMIN", "SUPPORT", "USER"]).optional(),
      reason: z.string().max(500).optional(),
      ticketUrl: z.string().max(150).optional(),
      notes: z.string().max(2000).optional(),
      confirm: z.string().optional(),
    }).parse(req.body);
    const target = await db.user.findUnique({ where: { id: req.params.id } });
    if (!target) throw new HttpError(404, "not_found");
    if (target.id === actor.id) throw new HttpError(400, "self", "Eigenes Konto kann nicht geändert werden");
    const actorRole = actor.globalRole as GlobalRole, targetRole = target.globalRole as GlobalRole;
    if (globalRank(targetRole) >= globalRank(actorRole)) throw new HttpError(403, "forbidden", "Ziel hat gleiche oder höhere Rolle");
    if (body.globalRole && !canAssignGlobalRole(actorRole, targetRole, body.globalRole)) throw new HttpError(403, "forbidden", "Rolle darf nicht vergeben werden");
    if (body.status === "BANNED" && body.confirm !== target.username) throw new HttpError(400, "confirm_required", "Zum Sperren Benutzernamen bestätigen");
    // Only a real open ticket in the official support guild can unlock a non-owner account.
    let approvalTicket: string | undefined;
    if (body.status === "APPROVED" && target.status !== "APPROVED") {
      if (!env.SUPPORT_GUILD_ID) throw new HttpError(503, "support_not_configured", "SUPPORT_GUILD_ID fehlt.");
      const match = /^https:\/\/discord\.com\/channels\/(\d{17,20})\/(\d{17,20})\/?$/.exec(body.ticketUrl ?? "");
      if (!match || match[1] !== env.SUPPORT_GUILD_ID) throw new HttpError(400, "ticket_required", "Link zum Freigabeticket im offiziellen LiveryLab-Discord erforderlich.");
      const ticket = await db.ticket.findFirst({ where: { guildId: env.SUPPORT_GUILD_ID, channelId: match[2], ownerId: target.discordId, category: "Dashboard-Freigabe", status: "open" } });
      if (!ticket) throw new HttpError(400, "ticket_required", "Kein offenes Dashboard-Freigabeticket dieses Nutzers gefunden.");
      approvalTicket = ticket.channelId;
    }
    const updated = await db.user.update({
      where: { id: target.id },
      data: {
        ...(body.status ? { status: body.status, statusReason: body.reason ?? null, statusChangedBy: actor.discordId } : {}),
        ...(body.globalRole ? { globalRole: body.globalRole } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
      omit: { accessTokenEnc: true, refreshTokenEnc: true },
    });
    if (body.status && ["SUSPENDED", "BANNED", "REJECTED"].includes(body.status)) {
      await db.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await audit(db, { actorId: actor.discordId, action: "admin.user.update", target: target.discordId, details: { status: body.status, globalRole: body.globalRole, reason: body.reason, approvalTicket } });
    return updated;
  });

  app.post<{ Params: { id: string } }>("/users/:id/revoke-sessions", async (req) => {
    const actor = requireGlobal(req, "ADMIN");
    const target = await db.user.findUnique({ where: { id: req.params.id } });
    if (!target) throw new HttpError(404, "not_found");
    if (globalRank(target.globalRole as GlobalRole) >= globalRank(actor.globalRole as GlobalRole) && target.id !== actor.id) throw new HttpError(403, "forbidden");
    const r = await db.session.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(db, { actorId: actor.discordId, action: "admin.user.revokeSessions", target: target.discordId });
    return { revoked: r.count };
  });

  app.get<{ Params: { id: string } }>("/users/:id/access-log", async (req) => {
    requireGlobal(req, "SUPPORT");
    return { items: await db.accessLog.findMany({ where: { userId: req.params.id }, orderBy: { createdAt: "desc" }, take: 100 }) };
  });

  // ---------- Server ----------
  app.get("/guilds", async (req) => {
    requireGlobal(req, "SUPPORT");
    const q = page.extend({ q: z.string().max(100).optional() }).parse(req.query);
    const where: Prisma.GuildWhereInput = q.q ? { OR: [{ name: { contains: q.q, mode: "insensitive" } }, { id: q.q }] } : {};
    const [items, total] = await Promise.all([
      db.guild.findMany({ where, orderBy: { memberCount: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit, include: { modules: { where: { enabled: true }, select: { module: true } } } }),
      db.guild.count({ where }),
    ]);
    return { items, total };
  });

  app.patch<{ Params: { id: string } }>("/guilds/:id", async (req) => {
    const actor = requireGlobal(req, "ADMIN");
    const body = z.object({ suspended: z.boolean() }).parse(req.body);
    const g = await db.guild.update({ where: { id: req.params.id }, data: body }).catch(() => null);
    if (!g) throw new HttpError(404, "not_found");
    await audit(db, { guildId: g.id, actorId: actor.discordId, action: "admin.guild.suspend", details: body });
    await bus.publishConfig({ type: "guildUpdated", guildId: g.id });
    return g;
  });

  app.post<{ Params: { id: string } }>("/guilds/:id/leave", async (req) => {
    const actor = requireGlobal(req, "OWNER");
    const body = z.object({ confirm: z.string() }).parse(req.body);
    const g = await db.guild.findUnique({ where: { id: req.params.id } });
    if (!g) throw new HttpError(404, "not_found");
    if (body.confirm !== g.name) throw new HttpError(400, "confirm_required", "Servernamen zur Bestätigung eingeben");
    const r = await bus.action({ type: "leaveGuild", guildId: g.id, requestedBy: actor.discordId, requestId: randomUUID() });
    await audit(db, { guildId: g.id, actorId: actor.discordId, action: "admin.guild.leave", details: r });
    if (!r.ok) throw new HttpError(502, "bot_action_failed", r.error);
    return r;
  });

  app.get<{ Params: { id: string } }>("/guilds/:id/export", async (req) => {
    const actor = requireGlobal(req, "ADMIN");
    const mods = await loadGuildModules(db, req.params.id);
    await audit(db, { guildId: req.params.id, actorId: actor.discordId, action: "admin.guild.export" });
    return { format: "liverylab-config", version: 1, guildId: req.params.id, modules: Object.fromEntries([...mods].map(([k, v]) => [k, { enabled: v.enabled, config: v.config }])) };
  });

  app.get<{ Params: { id: string } }>("/guilds/:id/diagnostics", async (req) => {
    requireGlobal(req, "SUPPORT");
    const [g, events, errors] = await Promise.all([
      db.guild.findUnique({ where: { id: req.params.id } }),
      db.securityEvent.count({ where: { guildId: req.params.id } }),
      db.auditLog.findMany({ where: { guildId: req.params.id, action: { startsWith: "error" } }, orderBy: { createdAt: "desc" }, take: 20 }),
    ]);
    if (!g) throw new HttpError(404, "not_found");
    return { guild: g, securityEvents: events, errors };
  });

  // ---------- System ----------
  const settingKeys = ["maintenance", "announcement", "featureFlags", "changelog"] as const;
  app.get("/system", async (req) => {
    requireGlobal(req, "ADMIN");
    const rows = await db.systemSetting.findMany({ where: { key: { in: [...settingKeys] } } });
    return Object.fromEntries(settingKeys.map((k) => [k, rows.find((r) => r.key === k)?.value ?? null]));
  });

  app.put("/system", async (req) => {
    const actor = requireGlobal(req, "SUPER_ADMIN");
    const body = z.object({
      maintenance: z.object({ enabled: z.boolean(), message: z.string().max(500) }).optional(),
      announcement: z.object({ enabled: z.boolean(), text: z.string().max(500), level: z.enum(["info", "warning"]) }).optional(),
      featureFlags: z.record(z.string().max(50), z.boolean()).optional(),
      changelog: z.array(z.object({ version: z.string().max(20), date: z.string().max(20), text: z.string().max(2000) })).max(100).optional(),
    }).parse(req.body);
    for (const [k, v] of Object.entries(body)) {
      if (v === undefined) continue;
      await db.systemSetting.upsert({ where: { key: k }, create: { key: k, value: v as Prisma.InputJsonValue, updatedBy: actor.discordId }, update: { value: v as Prisma.InputJsonValue, updatedBy: actor.discordId } });
    }
    await audit(db, { actorId: actor.discordId, action: "admin.system.update", details: Object.keys(body) });
    return { ok: true };
  });

  app.get("/audit", async (req) => {
    requireGlobal(req, "ADMIN");
    const q = page.extend({ action: z.string().max(60).optional() }).parse(req.query);
    const where = q.action ? { action: { startsWith: q.action } } : {};
    const [items, total] = await Promise.all([db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (q.page - 1) * q.limit, take: q.limit }), db.auditLog.count({ where })]);
    return { items, total };
  });

  // ---------- Backups ----------
  app.get("/backups", async (req) => {
    requireGlobal(req, "SUPER_ADMIN");
    return { items: await listBackups(db) };
  });

  app.post("/backups", async (req) => {
    const actor = requireGlobal(req, "SUPER_ADMIN");
    const body = z.object({ guildId: z.string().regex(/^\d{17,20}$/).optional() }).parse(req.body ?? {});
    const rec = await createBackup(db, key, env.BACKUP_DIR, actor.discordId, body.guildId);
    await audit(db, { guildId: body.guildId ?? null, actorId: actor.discordId, action: "admin.backup.create", target: rec.id });
    return rec;
  });

  app.post<{ Params: { id: string } }>("/backups/:id/verify", async (req) => {
    requireGlobal(req, "SUPER_ADMIN");
    const r = await readBackup(db, key, env.BACKUP_DIR, req.params.id);
    return { ok: true, guilds: Object.keys(r.data.guilds).length, checksum: r.record.checksum };
  });

  app.post<{ Params: { id: string } }>("/backups/:id/restore", async (req) => {
    const actor = requireGlobal(req, "OWNER");
    const body = z.object({
      guildId: z.string().regex(/^\d{17,20}$/), module: z.string().max(40).optional(),
      dryRun: z.boolean().default(true), confirm: z.literal("RESTORE").optional(),
    }).parse(req.body);
    if (!body.dryRun && body.confirm !== "RESTORE") throw new HttpError(400, "confirm_required");
    const r = await restoreBackup(db, key, env.BACKUP_DIR, req.params.id, body.guildId, body.module, body.dryRun, actor.discordId);
    if (!body.dryRun) {
      await audit(db, { guildId: body.guildId, actorId: actor.discordId, action: "admin.backup.restore", target: req.params.id, details: { module: body.module, changes: r.changes.length } });
      for (const c of r.changes) await bus.publishConfig({ type: "moduleUpdated", guildId: body.guildId, module: c.module });
    }
    return r;
  });
};
