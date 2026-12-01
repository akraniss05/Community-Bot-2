import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { encrypt, randomToken, sha256 } from "@liverylab/security";
import { csrfTokenFor, HttpError, noStore, requireUser, SESSION_COOKIE } from "../app";
import { avatarUrl } from "../discord";
import { redirectUri } from "../env";

const STATE_COOKIE = "ll_oauth_state";

export const authRoutes: FastifyPluginAsync = async (app) => {
  const { db, discord, env, key } = app.deps;
  const frontend = env.FRONTEND_URL ?? env.PUBLIC_URL;
  const loginPath = env.FRONTEND_URL ? "/login/" : "/login";
  const secure = env.PUBLIC_URL.startsWith("https://");
  const cookieBase = { path: "/", httpOnly: true, secure, sameSite: "lax" as const, signed: true };

  app.get("/login", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (_req, reply) => {
    const state = randomToken(24);
    reply.setCookie(STATE_COOKIE, state, { ...cookieBase, maxAge: 600 });
    const url = new URL("https://discord.com/oauth2/authorize");
    url.search = new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID, response_type: "code", redirect_uri: redirectUri(env),
      scope: "identify guilds", state,
    }).toString();
    return reply.redirect(url.toString());
  });

  app.get("/callback", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const q = z.object({ code: z.string().min(1).max(200), state: z.string().min(1).max(200) }).safeParse(req.query);
    const stateCookie = req.cookies[STATE_COOKIE];
    const unsigned = stateCookie ? req.unsignCookie(stateCookie) : null;
    reply.clearCookie(STATE_COOKIE, { path: "/" });
    if (!q.success || !unsigned?.valid || unsigned.value !== q.data.state) {
      return reply.redirect(`${frontend}${loginPath}?error=state`);
    }
    let tokens, du;
    try {
      tokens = await discord.exchangeCode(q.data.code, redirectUri(env));
      du = await discord.getUser(tokens.access_token);
    } catch {
      return reply.redirect(`${frontend}${loginPath}?error=discord`);
    }
    const isOwner = env.OWNER_DISCORD_IDS.includes(du.id);
    const tokenData = {
      accessTokenEnc: encrypt(tokens.access_token, key),
      refreshTokenEnc: encrypt(tokens.refresh_token, key),
      tokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
    };
    const user = await db.user.upsert({
      where: { discordId: du.id },
      create: {
        discordId: du.id, username: du.global_name || du.username, avatar: avatarUrl(du), ...tokenData,
        status: isOwner ? "APPROVED" : "PENDING", globalRole: isOwner ? "OWNER" : "USER", lastLoginAt: new Date(),
      },
      update: {
        username: du.global_name || du.username, avatar: avatarUrl(du), ...tokenData, lastLoginAt: new Date(),
        ...(isOwner ? { status: "APPROVED", globalRole: "OWNER" } : {}),
      },
    });
    if (user.status === "BANNED" || user.status === "SUSPENDED") {
      return reply.redirect(`${frontend}${loginPath}?error=${user.status.toLowerCase()}`);
    }
    const token = randomToken(32);
    await db.session.create({
      data: {
        id: sha256(token), userId: user.id, expiresAt: new Date(Date.now() + env.SESSION_DAYS * 86_400_000),
        ip: req.ip, userAgent: String(req.headers["user-agent"] ?? "").slice(0, 300),
      },
    });
    await db.accessLog.create({ data: { userId: user.id, action: "login", ip: req.ip } });
    app.deps.access.invalidate(user.id);
    reply.setCookie(SESSION_COOKIE, token, { ...cookieBase, maxAge: env.SESSION_DAYS * 86400 });
    return reply.redirect(`${frontend}${user.status === "APPROVED" ? "/dashboard" : "/pending"}${env.FRONTEND_URL ? "/" : ""}`);
  });

  app.post("/logout", async (req, reply) => {
    if (req.session) {
      await db.session.update({ where: { id: req.session.id }, data: { revokedAt: new Date() } });
      await db.accessLog.create({ data: { userId: req.session.userId, action: "logout", ip: req.ip } });
    }
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  app.get("/me", async (req, reply) => {
    noStore(reply);
    const u = requireUser(req);
    return {
      user: {
        id: u.id, discordId: u.discordId, username: u.username, avatar: u.avatar, status: u.status,
        globalRole: u.globalRole, locale: u.locale, statusReason: u.status === "REJECTED" ? u.statusReason : null,
      },
      csrfToken: csrfTokenFor(req, env.SESSION_SECRET),
    };
  });

  app.patch("/me", async (req) => {
    const u = requireUser(req);
    const body = z.object({ locale: z.enum(["de", "en"]) }).parse(req.body);
    await db.user.update({ where: { id: u.id }, data: { locale: body.locale } });
    return { ok: true };
  });

  app.get("/sessions", async (req) => {
    const u = requireUser(req);
    const s = await db.session.findMany({ where: { userId: u.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeen: "desc" } });
    return s.map((x) => ({ id: x.id.slice(0, 16), current: x.id === req.session!.id, ip: x.ip, userAgent: x.userAgent, createdAt: x.createdAt, lastSeen: x.lastSeen }));
  });

  app.delete<{ Params: { id: string } }>("/sessions/:id", async (req) => {
    const u = requireUser(req);
    if (!/^[0-9a-f]{16}$/.test(req.params.id)) throw new HttpError(400, "invalid");
    const r = await db.session.updateMany({ where: { userId: u.id, id: { startsWith: req.params.id }, revokedAt: null }, data: { revokedAt: new Date() } });
    return { revoked: r.count };
  });
};
