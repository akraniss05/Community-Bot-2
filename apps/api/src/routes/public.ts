import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { levelFromXp } from "@liverylab/shared";
import { HttpError } from "../app";
import { guildIconUrl } from "../discord";

export const publicRoutes: FastifyPluginAsync = async (app) => {
  const { db, bus } = app.deps;

  const botInviteUrl = () => {
    const id = app.deps.env.DISCORD_CLIENT_ID;
    if (!/^\d{17,20}$/.test(id)) throw new HttpError(503, "not_configured", "Bot-Einladung noch nicht eingerichtet");
    const url = new URL("https://discord.com/oauth2/authorize");
    url.search = new URLSearchParams({ client_id: id, scope: "bot applications.commands", permissions: "1101927607414" }).toString();
    return url.toString();
  };
  app.get("/invite", async (_req, reply) => reply.redirect(botInviteUrl()));
  app.get("/config", async () => ({ inviteUrl: botInviteUrl() }));

  app.get("/stats", async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=300");
    const [guilds, members] = await Promise.all([
      db.guild.count({ where: { botPresent: true } }),
      db.guild.aggregate({ _sum: { memberCount: true }, where: { botPresent: true } }),
    ]);
    return { guilds, members: members._sum.memberCount ?? 0 };
  });

  app.get("/status", async () => {
    const [dbOk, bot, sys] = await Promise.all([
      db.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
      bus.botStatus().catch(() => null),
      db.systemSetting.findMany({ where: { key: { in: ["maintenance", "announcement", "changelog"] } } }).catch(() => []),
    ]);
    const get = (k: string) => sys.find((s) => s.key === k)?.value ?? null;
    const fresh = bot && typeof bot.updatedAt === "number" && Date.now() - (bot.updatedAt as number) < 120_000;
    return {
      api: true, database: dbOk, bot: fresh ? { online: true, ping: bot!.ping, guilds: bot!.guilds, uptimeSec: bot!.uptimeSec } : { online: false },
      maintenance: get("maintenance"), announcement: get("announcement"), changelog: get("changelog"),
    };
  });

  /** Öffentliche Rangliste – nur wenn Leveling aktiv. Keine privaten Daten außer IDs/XP. */
  app.get<{ Params: { id: string } }>("/leaderboard/:id", async (req, reply) => {
    reply.header("Cache-Control", "public, max-age=60");
    if (!/^\d{17,20}$/.test(req.params.id)) throw new HttpError(400, "invalid");
    const q = z.object({ period: z.enum(["all", "week", "month"]).default("all") }).parse(req.query);
    const [guild, mod] = await Promise.all([
      db.guild.findUnique({ where: { id: req.params.id } }),
      db.moduleConfig.findUnique({ where: { guildId_module: { guildId: req.params.id, module: "leveling" } } }),
    ]);
    if (!guild || !guild.botPresent || guild.suspended || !mod?.enabled) throw new HttpError(404, "not_found");
    const orderField = q.period === "week" ? "weeklyXp" : q.period === "month" ? "monthlyXp" : "xp";
    const rows = await db.memberXp.findMany({ where: { guildId: guild.id, [orderField]: { gt: 0 } }, orderBy: { [orderField]: "desc" }, take: 100 });
    return {
      guild: { id: guild.id, name: guild.name, icon: guildIconUrl(guild) },
      items: rows.map((r, i) => ({ rank: i + 1, userId: r.userId, xp: r[orderField], totalXp: r.xp, level: levelFromXp(r.xp).level, messages: r.messages })),
    };
  });
};
