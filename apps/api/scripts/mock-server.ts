/**
 * Nur Entwicklung/E2E: API mit simulierter Discord-API und Demo-Daten.
 * Start: pnpm --filter @liverylab/api exec tsx scripts/mock-server.ts
 * Gibt ein Session-Cookie für einen Owner aus. NICHT in Produktion verwenden.
 */
import { createPrisma } from "@liverylab/database";
import { encrypt, parseKey, randomToken, sha256 } from "@liverylab/security";
import { buildApp, SESSION_COOKIE } from "../src/app";
import { MemoryBus } from "../src/bus";
import type { DiscordApi } from "../src/discord";
import { loadEnv } from "../src/env";

if (process.env.NODE_ENV === "production") throw new Error("Mock-Server nicht in Produktion starten");
const G = "990000000000000001";
const env = loadEnv({ ...process.env, NODE_ENV: "development", DISCORD_CLIENT_ID: "990000000000000099", DISCORD_CLIENT_SECRET: "x", DISCORD_BOT_TOKEN: "x", SESSION_SECRET: "mock".repeat(10), ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64"), API_PORT: process.env.API_PORT ?? "4000" });
const db = createPrisma(env.DATABASE_URL);
const roles = [{ id: "990000000000000010", name: "Admin", color: 0xec4899, position: 5, managed: false, permissions: "8" }, { id: "990000000000000011", name: "Moderator", color: 0x8b5cf6, position: 4, managed: false, permissions: "0" }, { id: "990000000000000012", name: "Mitglied", color: 0, position: 1, managed: false, permissions: "0" }, { id: G, name: "@everyone", color: 0, position: 0, managed: false, permissions: "104324673" }];
const discord: DiscordApi = {
  exchangeCode: async () => ({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: "" }), refresh: async () => ({ access_token: "a", refresh_token: "r", expires_in: 3600, scope: "" }),
  getUser: async () => ({ id: "990000000000000050", username: "owner" }),
  getUserGuilds: async () => [{ id: G, name: "Aurora Racing Community", icon: null, owner: true, permissions: "8" }, { id: "990000000000000002", name: "Testserver ohne Bot", icon: null, owner: false, permissions: "32" }],
  getChannels: async () => [{ id: "990000000000000020", name: "willkommen", type: 0, position: 0 }, { id: "990000000000000021", name: "mod-log", type: 0, position: 1 }, { id: "990000000000000022", name: "Join to Create", type: 2, position: 2 }, { id: "990000000000000023", name: "Support", type: 4, position: 3 }],
  getRoles: async () => roles, getMember: async () => ({ roles: ["990000000000000010"] }),
  searchMembers: async (_g, q) => [{ user: { id: "990000000000000060", username: q.toLowerCase(), global_name: q }, roles: ["990000000000000012"], joined_at: new Date().toISOString() }],
};
await db.guild.upsert({ where: { id: G }, create: { id: G, name: "Aurora Racing Community", memberCount: 1284 }, update: {} });
const u = await db.user.upsert({ where: { discordId: "990000000000000050" }, create: { discordId: "990000000000000050", username: "owner", status: "APPROVED", globalRole: "OWNER", accessTokenEnc: encrypt("x", parseKey(env.ENCRYPTION_KEY)), tokenExpiresAt: new Date(Date.now() + 9e8) }, update: {} });
await db.user.upsert({ where: { discordId: "990000000000000051" }, create: { discordId: "990000000000000051", username: "neuling", status: "PENDING" }, update: {} });
for (let d = 0; d < 30; d++) {
  const date = new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10);
  await db.statDaily.upsert({ where: { guildId_date: { guildId: G, date } }, create: { guildId: G, date, joins: 5 + ((d * 7) % 13), leaves: (d * 3) % 6, messages: 300 + ((d * 97) % 400), voiceMinutes: 200 + d * 5, cases: d % 3 }, update: {} });
}
if (!(await db.modCase.count({ where: { guildId: G } }))) {
  for (let k = 1; k <= 6; k++) await db.modCase.create({ data: { guildId: G, caseNumber: k, type: ["warn", "timeout", "warn", "ban", "kick", "warn"][k - 1]!, userId: "99000000000000007" + k, userTag: `user${k}`, moderatorId: "990000000000000050", reason: "Spam im Chat", automatic: k === 2 } });
  await db.securityEvent.create({ data: { guildId: G, type: "young_account", userId: "990000000000000071", details: { reasons: ["junger Account"] } } });
  await db.securityEvent.create({ data: { guildId: G, type: "automod", userId: "990000000000000072", details: { rule: "Phishing", test: true } } });
}
const token = randomToken();
await db.session.create({ data: { id: sha256(token), userId: u.id, expiresAt: new Date(Date.now() + 86_400_000) } });
const app = await buildApp({ db, discord, env, bus: new MemoryBus() });
await app.listen({ port: env.API_PORT, host: "127.0.0.1" });
console.log(`COOKIE ${SESSION_COOKIE}=${app.signCookie(token)}`);
