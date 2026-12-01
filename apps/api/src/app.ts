import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { ZodError } from "zod";
import type { DB, User, Session } from "@liverylab/database";
import { csrfFor, parseKey, sha256, verifyCsrf } from "@liverylab/security";
import { atLeast, globalRank, type GlobalRole, type GuildLevel } from "@liverylab/shared";
import type { Bus } from "./bus";
import type { DiscordApi } from "./discord";
import type { Env } from "./env";
import { GuildAccess } from "./access";
import { authRoutes } from "./routes/auth";
import { guildRoutes } from "./routes/guilds";
import { adminRoutes } from "./routes/admin";
import { publicRoutes } from "./routes/public";

export const SESSION_COOKIE = "ll_session";

export interface Deps { db: DB; discord: DiscordApi; env: Env; bus: Bus }

declare module "fastify" {
  interface FastifyRequest {
    user: User | null;
    session: Session | null;
  }
  interface FastifyInstance {
    deps: Deps & { key: Buffer; access: GuildAccess };
  }
}

export class HttpError extends Error {
  constructor(public statusCode: number, public code: string, message?: string, public extra?: Record<string, unknown>) {
    super(message ?? code);
  }
}

export async function buildApp(deps: Deps) {
  const app = Fastify({
    logger: deps.env.NODE_ENV === "test" ? false : { level: "info", redact: ["req.headers.cookie", "req.headers.authorization", "req.headers[\"x-csrf-token\"]"] },
    trustProxy: deps.env.TRUST_PROXY,
    bodyLimit: 1_048_576,
  });
  const key = parseKey(deps.env.ENCRYPTION_KEY);
  app.decorate("deps", { ...deps, key, access: new GuildAccess(deps, key) });
  app.decorateRequest("user", null);
  app.decorateRequest("session", null);

  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: "same-site" },
  });
  if (deps.env.FRONTEND_URL) {
    await app.register(cors, {
      origin: deps.env.FRONTEND_URL,
      credentials: true,
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    });
  }
  await app.register(cookie, { secret: deps.env.SESSION_SECRET });
  await app.register(rateLimit, {
    max: 180,
    timeWindow: "1 minute",
    keyGenerator: (req) => req.cookies?.[SESSION_COOKIE] ? sha256(req.cookies[SESSION_COOKIE]!).slice(0, 24) : req.ip,
  });

  // Session laden
  app.addHook("preHandler", async (req) => {
    const raw = req.cookies[SESSION_COOKIE];
    if (!raw) return;
    const unsigned = req.unsignCookie(raw);
    if (!unsigned.valid || !unsigned.value) return;
    const s = await deps.db.session.findUnique({ where: { id: sha256(unsigned.value) }, include: { user: true } });
    if (!s || s.revokedAt || s.expiresAt < new Date()) return;
    if (s.user.status === "BANNED" || s.user.status === "SUSPENDED") return;
    req.session = s;
    req.user = s.user;
    if (Date.now() - s.lastSeen.getTime() > 5 * 60_000) {
      await deps.db.session.update({ where: { id: s.id }, data: { lastSeen: new Date() } }).catch(() => undefined);
    }
  });

  // CSRF für alle schreibenden Anfragen mit Session
  app.addHook("preHandler", async (req) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
    if (!req.session) return; // ohne Session greift Auth-Prüfung
    const token = req.headers["x-csrf-token"];
    if (!verifyCsrf(req.session.id, typeof token === "string" ? token : undefined, deps.env.SESSION_SECRET)) {
      throw new HttpError(403, "csrf", "CSRF-Token ungültig");
    }
  });

  // Wartungsmodus
  app.addHook("preHandler", async (req) => {
    if (!req.url.startsWith("/api/guilds")) return;
    const m = await deps.db.systemSetting.findUnique({ where: { key: "maintenance" } });
    const v = m?.value as { enabled?: boolean; message?: string } | undefined;
    if (v?.enabled && !(req.user && globalRank(req.user.globalRole as GlobalRole) >= globalRank("ADMIN"))) {
      throw new HttpError(503, "maintenance", v.message || "Wartungsarbeiten");
    }
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.statusCode).send({ error: err.code, message: err.message, ...err.extra });
    if (err instanceof ZodError) return reply.status(400).send({ error: "validation", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
    const e = err as { statusCode?: number; message?: string };
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: "request", message: e.message });
    req.log.error(err);
    return reply.status(500).send({ error: "internal", message: "Interner Fehler" });
  });

  app.get("/", async () => ({ ok: true, service: "LiveryLab Community API" }));
  app.get("/health", async () => ({ ok: true }));
  app.get("/ready", async (_req, reply) => {
    try { await deps.db.$queryRaw`SELECT 1`; return { ok: true, redis: await deps.bus.ping() }; }
    catch { return reply.status(503).send({ ok: false }); }
  });

  await app.register(authRoutes, { prefix: "/api/auth" });
  await app.register(publicRoutes, { prefix: "/api/public" });
  await app.register(guildRoutes, { prefix: "/api/guilds" });
  await app.register(adminRoutes, { prefix: "/api/admin" });
  return app;
}

export const csrfTokenFor = (req: FastifyRequest, secret: string) => (req.session ? csrfFor(req.session.id, secret) : null);

// ---------- Guards ----------
export function requireUser(req: FastifyRequest): User {
  if (!req.user) throw new HttpError(401, "unauthenticated", "Bitte anmelden");
  return req.user;
}

export function requireApproved(req: FastifyRequest): User {
  const u = requireUser(req);
  if (u.status !== "APPROVED") throw new HttpError(403, u.status === "REJECTED" ? "rejected" : "pending", "Konto nicht freigegeben");
  return u;
}

export function requireGlobal(req: FastifyRequest, min: GlobalRole): User {
  const u = requireApproved(req);
  if (globalRank(u.globalRole as GlobalRole) < globalRank(min)) throw new HttpError(403, "forbidden", "Keine Berechtigung");
  return u;
}

export async function requireGuild(req: FastifyRequest, guildId: string, need: GuildLevel) {
  const u = requireApproved(req);
  if (!/^\d{17,20}$/.test(guildId)) throw new HttpError(400, "invalid_guild");
  const app = req.server;
  const level = await app.deps.access.level(u, guildId);
  if (!atLeast(level, need)) throw new HttpError(403, "forbidden", "Keine Berechtigung für diesen Server");
  const guild = await app.deps.db.guild.findUnique({ where: { id: guildId } });
  if (!guild || !guild.botPresent) throw new HttpError(404, "bot_not_in_guild", "Bot ist nicht auf diesem Server");
  if (guild.suspended) throw new HttpError(403, "guild_suspended", "Server wurde gesperrt");
  return { user: u, level, guild };
}

/** URL-Prüfung (SSRF) mit sauberem 400-Fehler. */
export async function checkUrl(url: string, resolve = true) {
  const { assertSafeUrl } = await import("@liverylab/security");
  try { await assertSafeUrl(url, resolve); }
  catch (e) { throw new HttpError(400, "unsafe_url", `${(e as Error).message}: ${url.slice(0, 100)}`); }
}

export const noStore = (reply: FastifyReply) => reply.header("Cache-Control", "no-store");
