/**
 * API-Integrationstests: echte PostgreSQL, gemockte Discord-API, MemoryBus.
 * Benötigt TEST_DATABASE_URL, sonst übersprungen.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createPrisma, type DB } from "@liverylab/database";
import { csrfFor, encrypt, parseKey, randomToken, sha256 } from "@liverylab/security";
import { buildApp, SESSION_COOKIE } from "../src/app";
import { MemoryBus } from "../src/bus";
import type { DiscordApi, PartialGuild } from "../src/discord";
import { loadEnv } from "../src/env";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

const G1 = "800000000000000001"; // Nutzer ist Admin
const G2 = "800000000000000002"; // fremder Server
const G3 = "800000000000000003"; // Nutzer Mitglied ohne Rechte, aber Rolle
const ROLE = "800000000000000099";
const CH = "800000000000000050";

const env = loadEnv({
  NODE_ENV: "test", DISCORD_CLIENT_ID: "1", DISCORD_CLIENT_SECRET: "s", DISCORD_BOT_TOKEN: "t",
  OWNER_DISCORD_IDS: "700000000000000001", SUPPORT_GUILD_ID: G1, SESSION_SECRET: "x".repeat(40),
  ENCRYPTION_KEY: Buffer.alloc(32, 3).toString("base64"), DATABASE_URL: url ?? "postgres://x", PUBLIC_URL: "http://localhost:3000",
  BACKUP_DIR: "/tmp/ll-test-backups",
});
const key = parseKey(env.ENCRYPTION_KEY);

const userGuilds: Record<string, PartialGuild[]> = {};
const discord: DiscordApi = {
  exchangeCode: async (code) => ({ access_token: "at-" + code, refresh_token: "rt", expires_in: 3600, scope: "identify guilds" }),
  refresh: async () => ({ access_token: "at2", refresh_token: "rt2", expires_in: 3600, scope: "" }),
  getUser: async (at) => ({ id: at === "at-owner" ? "700000000000000001" : "700000000000000555", username: at === "at-owner" ? "owner" : "newbie" }),
  getUserGuilds: async (at) => userGuilds[at] ?? [],
  getChannels: async () => [{ id: CH, name: "general", type: 0, position: 0 }],
  getRoles: async () => [{ id: ROLE, name: "Mods", color: 0, position: 1, managed: false, permissions: "0" }],
  getMember: async (_g, u) => (u === "700000000000000003" ? { roles: [ROLE] } : null),
  searchMembers: async () => [],
};

d("API", () => {
  let db: DB;
  let bus: MemoryBus;
  let app: Awaited<ReturnType<typeof buildApp>>;

  async function makeUser(discordId: string, status: "PENDING" | "APPROVED" | "REJECTED" | "BANNED", role: "OWNER" | "SUPER_ADMIN" | "ADMIN" | "SUPPORT" | "USER" = "USER") {
    await db.user.deleteMany({ where: { discordId } });
    const u = await db.user.create({ data: { discordId, username: "u" + discordId.slice(-3), status, globalRole: role, accessTokenEnc: encrypt("tok-" + discordId, key), tokenExpiresAt: new Date(Date.now() + 3600_000) } });
    const token = randomToken();
    await db.session.create({ data: { id: sha256(token), userId: u.id, expiresAt: new Date(Date.now() + 86_400_000) } });
    const signed = app.signCookie(token);
    return { user: u, cookie: `${SESSION_COOKIE}=${signed}`, csrf: csrfFor(sha256(token), env.SESSION_SECRET) };
  }

  beforeAll(async () => {
    db = createPrisma(url);
    bus = new MemoryBus();
    app = await buildApp({ db, discord, env, bus });
    await db.memberXp.deleteMany({ where: { guildId: { in: [G1, G2, G3] } } });
    for (const id of [G1, G2, G3]) {
      await db.guild.deleteMany({ where: { id } });
      await db.guild.create({ data: { id, name: "Guild " + id.slice(-1), memberCount: 10 } });
    }
    userGuilds["tok-700000000000000002"] = [{ id: G1, name: "G1", icon: null, owner: false, permissions: "8" }, { id: G3, name: "G3", icon: null, owner: false, permissions: "0" }];
    userGuilds["tok-700000000000000003"] = [{ id: G3, name: "G3", icon: null, owner: false, permissions: "0" }];
  });
  beforeEach(() => { bus.configEvents = []; bus.actions = []; });
  afterAll(async () => {
    await db.guild.deleteMany({ where: { id: { in: [G1, G2, G3] } } });
    for (const t of ["configHistory", "auditLog", "modCase", "memberXp", "ticket"] as const) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (db as any)[t].deleteMany({ where: { guildId: { in: [G1, G2, G3] } } });
    }
    await db.user.deleteMany({ where: { discordId: { startsWith: "7000000000000" } } });
    await app.close();
    await db.$disconnect();
  });

  it("Static Pages: strict CORS, public invite and OAuth redirect to frontend", async () => {
    const frontend = "https://livery-lab.app";
    const splitEnv = { ...env, FRONTEND_URL: frontend, PUBLIC_URL: "https://public-api.livery-lab.app", DISCORD_CLIENT_ID: "100000000000000001" };
    const split = await buildApp({ db, discord, env: splitEnv, bus });
    try {
      const cors = await split.inject({ method: "OPTIONS", url: "/api/auth/me", headers: { origin: frontend, "access-control-request-method": "GET" } });
      expect(cors.statusCode).toBe(204);
      expect(cors.headers["access-control-allow-origin"]).toBe(frontend);
      expect(cors.headers["access-control-allow-credentials"]).toBe("true");
      const foreign = await split.inject({ url: "/api/public/config", headers: { origin: "https://foreign.example" } });
      expect(foreign.headers["access-control-allow-origin"]).not.toBe("https://foreign.example");
      const invite = await split.inject({ url: "/api/public/config", headers: { origin: frontend } });
      expect(invite.json().inviteUrl).toContain("client_id=100000000000000001");
      const login = await split.inject({ url: "/api/auth/login" });
      const url = new URL(String(login.headers.location));
      expect(url.searchParams.get("redirect_uri")).toBe("https://public-api.livery-lab.app/api/auth/callback");
      const invalid = await split.inject({ url: "/api/auth/callback?code=x&state=y" });
      expect(invalid.headers.location).toBe(frontend + "/login/?error=state");
    } finally { await split.close(); }
  });

  it("Health + Sicherheitsheader", async () => {
    const r = await app.inject({ url: "/health" });
    expect(r.statusCode).toBe(200);
    expect(r.headers["x-content-type-options"]).toBe("nosniff");
    expect(r.headers["x-frame-options"]).toBeDefined();
  });

  it("ohne Login: 401", async () => {
    expect((await app.inject({ url: "/api/guilds" })).statusCode).toBe(401);
    expect((await app.inject({ url: "/api/admin/overview" })).statusCode).toBe(401);
  });

  it("OAuth: State-Prüfung, neuer Nutzer = PENDING, Owner = APPROVED", async () => {
    const bad = await app.inject({ url: "/api/auth/callback?code=x&state=y" });
    expect(bad.headers.location).toContain("error=state");

    const login = await app.inject({ url: "/api/auth/login" });
    expect(login.statusCode).toBe(302);
    const loc = new URL(login.headers.location as string);
    const state = loc.searchParams.get("state")!;
    const stateCookie = (login.headers["set-cookie"] as string).split(";")[0];

    const cb = await app.inject({ url: `/api/auth/callback?code=newbie&state=${state}`, headers: { cookie: stateCookie } });
    expect(cb.headers.location).toBe("http://localhost:3000/pending");
    const u = await db.user.findUnique({ where: { discordId: "700000000000000555" } });
    expect(u?.status).toBe("PENDING");
    expect(u?.accessTokenEnc).not.toContain("at-newbie"); // verschlüsselt
    const sessionCookie = [cb.headers["set-cookie"]].flat().find((c) => c!.startsWith(SESSION_COOKIE))!.split(";")[0]!;
    const me = await app.inject({ url: "/api/auth/me", headers: { cookie: sessionCookie } });
    expect(me.json().user.status).toBe("PENDING");
    expect(me.json().csrfToken).toBeTruthy();
    expect((await app.inject({ url: "/api/guilds", headers: { cookie: sessionCookie } })).json().error).toBe("pending");

    const login2 = await app.inject({ url: "/api/auth/login" });
    const st2 = new URL(login2.headers.location as string).searchParams.get("state")!;
    const cb2 = await app.inject({ url: `/api/auth/callback?code=owner&state=${st2}`, headers: { cookie: (login2.headers["set-cookie"] as string).split(";")[0] } });
    expect(cb2.headers.location).toBe("http://localhost:3000/dashboard");
    const owner = await db.user.findUnique({ where: { discordId: "700000000000000001" } });
    expect(owner?.globalRole).toBe("OWNER");
  });

  it("gefälschtes Session-Cookie wird ignoriert", async () => {
    const r = await app.inject({ url: "/api/auth/me", headers: { cookie: `${SESSION_COOKIE}=abc.def` } });
    expect(r.statusCode).toBe(401);
  });

  it("Serverliste nur mit Berechtigung; Rollen-basierter Zugang", async () => {
    const a = await makeUser("700000000000000002", "APPROVED");
    const list = (await app.inject({ url: "/api/guilds", headers: { cookie: a.cookie } })).json();
    expect(list.guilds.map((g: { id: string }) => g.id)).toEqual([G1]);

    // G3: Rolle als Moderator freigeben -> Zugang MODERATOR
    await db.moduleConfig.create({ data: { guildId: G3, module: "general", enabled: true, config: { dashboardModerators: [ROLE] } } });
    const m = await makeUser("700000000000000003", "APPROVED");
    expect((await app.inject({ url: `/api/guilds/${G3}/cases`, headers: { cookie: m.cookie } })).statusCode).toBe(200);
    // Moderator darf nicht konfigurieren
    const put = await app.inject({ method: "PUT", url: `/api/guilds/${G3}/modules/afk`, headers: { cookie: m.cookie, "x-csrf-token": m.csrf }, payload: { enabled: true, version: 0 } });
    expect(put.statusCode).toBe(403);
  });

  it("serverübergreifender Zugriff blockiert", async () => {
    const a = await makeUser("700000000000000002", "APPROVED");
    for (const path of ["", "/modules", "/cases", "/tickets", "/security", "/analytics", "/logs"]) {
      const r = await app.inject({ url: `/api/guilds/${G2}${path}`, headers: { cookie: a.cookie } });
      expect(r.statusCode, path).toBe(403);
    }
    expect((await app.inject({ url: `/api/guilds/abc/modules`, headers: { cookie: a.cookie } })).statusCode).toBe(400);
  });

  it("CSRF erforderlich für Änderungen", async () => {
    const a = await makeUser("700000000000000002", "APPROVED");
    const r = await app.inject({ method: "PUT", url: `/api/guilds/${G1}/modules/afk`, headers: { cookie: a.cookie }, payload: { enabled: true, version: 0 } });
    expect(r.statusCode).toBe(403);
    expect(r.json().error).toBe("csrf");
  });

  it("Modul speichern: Validierung, Version, Konflikt, Historie, Event", async () => {
    const a = await makeUser("700000000000000002", "APPROVED");
    const h = { cookie: a.cookie, "x-csrf-token": a.csrf };
    const invalid = await app.inject({ method: "PUT", url: `/api/guilds/${G1}/modules/antiraid`, headers: h, payload: { config: { joinThreshold: 1 }, version: 0 } });
    expect(invalid.statusCode).toBe(400);

    const ok = await app.inject({ method: "PUT", url: `/api/guilds/${G1}/modules/antiraid`, headers: h, payload: { enabled: true, config: { joinThreshold: 20, alertChannel: CH }, version: 0 } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().version).toBe(1);
    expect(ok.json().config.joinThreshold).toBe(20);
    expect(ok.json().warnings).toEqual([]);
    expect(bus.configEvents).toEqual([{ type: "moduleUpdated", guildId: G1, module: "antiraid" }]);

    const conflict = await app.inject({ method: "PUT", url: `/api/guilds/${G1}/modules/antiraid`, headers: h, payload: { enabled: false, version: 0 } });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().current.version).toBe(1);

    const gone = await app.inject({ method: "PUT", url: `/api/guilds/${G1}/modules/antiraid`, headers: h, payload: { config: { joinThreshold: 20, alertChannel: "800000000000000077" }, version: 1 } });
    expect(gone.json().warnings[0]).toContain("existiert nicht mehr");

    const hist = (await app.inject({ url: `/api/guilds/${G1}/modules/antiraid/history`, headers: h })).json();
    expect(hist.history.length).toBe(2);
    const restore = await app.inject({ method: "POST", url: `/api/guilds/${G1}/modules/antiraid/restore/1`, headers: h });
    expect(restore.json().config.alertChannel).toBe(CH);
    expect(await db.auditLog.count({ where: { guildId: G1, action: "module.update" } })).toBe(2);

    const unknown = await app.inject({ method: "PUT", url: `/api/guilds/${G1}/modules/hack`, headers: h, payload: { version: 0 } });
    expect(unknown.statusCode).toBe(404);
  });

  it("SSRF bei Banner-URL blockiert", async () => {
    const a = await makeUser("700000000000000002", "APPROVED");
    const cur = (await app.inject({ url: `/api/guilds/${G1}/modules`, headers: { cookie: a.cookie } })).json().modules.find((m: { id: string }) => m.id === "welcome");
    const r = await app.inject({ method: "PUT", url: `/api/guilds/${G1}/modules/welcome`, headers: { cookie: a.cookie, "x-csrf-token": a.csrf }, payload: { config: { bannerUrl: "https://127.0.0.1/a.png" }, version: cur.version } });
    expect(r.statusCode).toBe(400);
    expect(r.json().error).toBe("unsafe_url");
  });

  it("Vorlage: Vorschau ändert nichts, Anwenden braucht Bestätigung", async () => {
    const a = await makeUser("700000000000000002", "APPROVED");
    const h = { cookie: a.cookie, "x-csrf-token": a.csrf };
    const prev = await app.inject({ method: "POST", url: `/api/guilds/${G1}/templates/support`, headers: h, payload: { dryRun: true } });
    expect(prev.json().changes.length).toBeGreaterThan(0);
    expect(await db.moduleConfig.findUnique({ where: { guildId_module: { guildId: G1, module: "tickets" } } })).toBeNull();
    const noConfirm = await app.inject({ method: "POST", url: `/api/guilds/${G1}/templates/support`, headers: h, payload: { dryRun: false } });
    expect(noConfirm.statusCode).toBe(400);
    const apply = await app.inject({ method: "POST", url: `/api/guilds/${G1}/templates/support`, headers: h, payload: { dryRun: false, confirm: "APPLY" } });
    expect(apply.statusCode).toBe(200);
    expect((await db.moduleConfig.findUnique({ where: { guildId_module: { guildId: G1, module: "tickets" } } }))?.enabled).toBe(true);
  });

  it("Panel veröffentlichen ohne Bot -> 502, nicht für nicht-publizierbare Module", async () => {
    const a = await makeUser("700000000000000002", "APPROVED");
    const h = { cookie: a.cookie, "x-csrf-token": a.csrf };
    expect((await app.inject({ method: "POST", url: `/api/guilds/${G1}/modules/afk/publish`, headers: h, payload: {} })).statusCode).toBe(400);
    const r = await app.inject({ method: "POST", url: `/api/guilds/${G1}/modules/tickets/publish`, headers: h, payload: {} });
    expect(r.statusCode).toBe(502);
    expect(bus.actions[0]?.type).toBe("publishPanel");
  });

  it("Admin: Freigabe, Rechteeskalation blockiert, Sessions widerrufen", async () => {
    const owner = await makeUser("700000000000000001", "APPROVED", "OWNER");
    const admin = await makeUser("700000000000000004", "APPROVED", "ADMIN");
    const pending = await makeUser("700000000000000005", "PENDING");
    const normal = await makeUser("700000000000000002", "APPROVED");

    expect((await app.inject({ url: "/api/admin/users", headers: { cookie: normal.cookie } })).statusCode).toBe(403);

    const approvalChannel = "800000000000000087";
    const approvalHeaders = { cookie: admin.cookie, "x-csrf-token": admin.csrf };
    const approvalPath = `/api/admin/users/${pending.user.id}`;
    const ticketUrl = `https://discord.com/channels/${G1}/${approvalChannel}`;
    const missingTicket = await app.inject({ method: "PATCH", url: approvalPath, headers: approvalHeaders, payload: { status: "APPROVED" } });
    expect(missingTicket.statusCode).toBe(400);
    await db.ticket.deleteMany({ where: { channelId: approvalChannel } });
    await db.ticket.create({ data: { guildId: G1, number: 98765, channelId: approvalChannel, ownerId: normal.user.discordId, category: "Dashboard-Freigabe", status: "open" } });
    const wrongOwner = await app.inject({ method: "PATCH", url: approvalPath, headers: approvalHeaders, payload: { status: "APPROVED", ticketUrl } });
    expect(wrongOwner.statusCode).toBe(400);
    await db.ticket.update({ where: { channelId: approvalChannel }, data: { ownerId: pending.user.discordId } });
    const wrongGuild = await app.inject({ method: "PATCH", url: approvalPath, headers: approvalHeaders, payload: { status: "APPROVED", ticketUrl: `https://discord.com/channels/${G2}/${approvalChannel}` } });
    expect(wrongGuild.statusCode).toBe(400);
    await db.ticket.update({ where: { channelId: approvalChannel }, data: { status: "closed" } });
    const closed = await app.inject({ method: "PATCH", url: approvalPath, headers: approvalHeaders, payload: { status: "APPROVED", ticketUrl } });
    expect(closed.statusCode).toBe(400);
    await db.ticket.update({ where: { channelId: approvalChannel }, data: { status: "open", category: "Support" } });
    const wrongCategory = await app.inject({ method: "PATCH", url: approvalPath, headers: approvalHeaders, payload: { status: "APPROVED", ticketUrl } });
    expect(wrongCategory.statusCode).toBe(400);
    await db.ticket.update({ where: { channelId: approvalChannel }, data: { category: "Dashboard-Freigabe" } });
    const approve = await app.inject({ method: "PATCH", url: approvalPath, headers: approvalHeaders, payload: { status: "APPROVED", reason: "ok", ticketUrl } });
    expect(approve.statusCode).toBe(200);
    expect(approve.json().accessTokenEnc).toBeUndefined();

    const esc = await app.inject({ method: "PATCH", url: `/api/admin/users/${pending.user.id}`, headers: { cookie: admin.cookie, "x-csrf-token": admin.csrf }, payload: { globalRole: "SUPER_ADMIN" } });
    expect(esc.statusCode).toBe(403);
    const onOwner = await app.inject({ method: "PATCH", url: `/api/admin/users/${owner.user.id}`, headers: { cookie: admin.cookie, "x-csrf-token": admin.csrf }, payload: { status: "BANNED", confirm: owner.user.username } });
    expect(onOwner.statusCode).toBe(403);

    const banNoConfirm = await app.inject({ method: "PATCH", url: `/api/admin/users/${normal.user.id}`, headers: { cookie: owner.cookie, "x-csrf-token": owner.csrf }, payload: { status: "BANNED" } });
    expect(banNoConfirm.statusCode).toBe(400);
    const ban = await app.inject({ method: "PATCH", url: `/api/admin/users/${normal.user.id}`, headers: { cookie: owner.cookie, "x-csrf-token": owner.csrf }, payload: { status: "BANNED", confirm: normal.user.username } });
    expect(ban.statusCode).toBe(200);
    expect((await app.inject({ url: "/api/auth/me", headers: { cookie: normal.cookie } })).statusCode).toBe(401);

    const ov = await app.inject({ url: "/api/admin/overview", headers: { cookie: admin.cookie } });
    expect(ov.json().database).toBe(true);
    expect((await app.inject({ method: "PUT", url: "/api/admin/system", headers: { cookie: admin.cookie, "x-csrf-token": admin.csrf }, payload: {} })).statusCode).toBe(403);
  });

  it("Wartungsmodus sperrt Server-Dashboard für Nicht-Admins", async () => {
    const owner = await makeUser("700000000000000001", "APPROVED", "OWNER");
    const a = await makeUser("700000000000000002", "APPROVED");
    await app.inject({ method: "PUT", url: "/api/admin/system", headers: { cookie: owner.cookie, "x-csrf-token": owner.csrf }, payload: { maintenance: { enabled: true, message: "Update" } } });
    expect((await app.inject({ url: "/api/guilds", headers: { cookie: a.cookie } })).statusCode).toBe(503);
    await app.inject({ method: "PUT", url: "/api/admin/system", headers: { cookie: owner.cookie, "x-csrf-token": owner.csrf }, payload: { maintenance: { enabled: false, message: "" } } });
    expect((await app.inject({ url: "/api/guilds", headers: { cookie: a.cookie } })).statusCode).toBe(200);
  });

  it("Backup: erstellen, prüfen, Vorschau, Wiederherstellen", async () => {
    const owner = await makeUser("700000000000000001", "APPROVED", "OWNER");
    const h = { cookie: owner.cookie, "x-csrf-token": owner.csrf };
    const b = await app.inject({ method: "POST", url: "/api/admin/backups", headers: h, payload: { guildId: G1 } });
    expect(b.statusCode).toBe(200);
    const id = b.json().id;
    expect((await app.inject({ method: "POST", url: `/api/admin/backups/${id}/verify`, headers: h })).json().ok).toBe(true);
    const prev = await app.inject({ method: "POST", url: `/api/admin/backups/${id}/restore`, headers: h, payload: { guildId: G1, dryRun: true } });
    expect(prev.json().changes.length).toBeGreaterThan(0);
    const noConf = await app.inject({ method: "POST", url: `/api/admin/backups/${id}/restore`, headers: h, payload: { guildId: G1, dryRun: false } });
    expect(noConf.statusCode).toBe(400);
    const ok = await app.inject({ method: "POST", url: `/api/admin/backups/${id}/restore`, headers: h, payload: { guildId: G1, module: "antiraid", dryRun: false, confirm: "RESTORE" } });
    expect(ok.json().changes).toHaveLength(1);
  });

  it("Öffentliche Rangliste nur bei aktivem Leveling", async () => {
    expect((await app.inject({ url: `/api/public/leaderboard/${G1}` })).statusCode).toBe(404);
    await db.moduleConfig.create({ data: { guildId: G1, module: "leveling", enabled: true, config: {} } });
    await db.memberXp.create({ data: { guildId: G1, userId: "1", xp: 500, weeklyXp: 10 } });
    const r = await app.inject({ url: `/api/public/leaderboard/${G1}?period=week` });
    expect(r.json().items[0].xp).toBe(10);
    expect(r.json().items[0].level).toBe(3);
    await db.memberXp.deleteMany({ where: { guildId: G1 } });
  });
});
