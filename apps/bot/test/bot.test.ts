/**
 * Bot-Tests ohne Discord-Verbindung: Registrierung aller Module, Befehls-JSON gegen
 * Discord-Limits, Moderation/Eskalation mit simulierten Discord-Objekten gegen echte DB.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client, GatewayIntentBits } from "discord.js";
import { createPrisma, type DB } from "@liverylab/database";
import { Bot } from "../src/core/bot";
import { applyAction, setupModeration } from "../src/modules/moderation";
import { setupUtility } from "../src/modules/utility";
import { setupQuarantineRelease, setupSecurity } from "../src/modules/security";
import { setupVerification } from "../src/modules/verification";
import { setupWelcome } from "../src/modules/welcome";
import { setupLogging } from "../src/modules/logging";
import { setupTempVoice } from "../src/modules/tempvoice";
import { setupTickets } from "../src/modules/tickets";
import { setupApplications, setupGiveaways, setupLeveling, setupMisc, setupRoleMenus, setupSuggestions, setupTeamLists } from "../src/modules/community";
import { guildLog } from "../src/core/guildlog";

const url = process.env.TEST_DATABASE_URL;
const env = { NODE_ENV: "test", DISCORD_BOT_TOKEN: "x", DISCORD_CLIENT_ID: "1", DATABASE_URL: url ?? "postgres://x", PUBLIC_URL: "http://localhost:3000", BOT_HEALTH_PORT: 0, SHARD_COUNT: "auto" } as const;

function makeBot(db: DB) {
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  const bot = new Bot(client, db, env as never);
  setupModeration(bot); setupUtility(bot); setupSecurity(bot); setupQuarantineRelease(bot); setupVerification(bot); setupWelcome(bot);
  setupLogging(bot); setupTempVoice(bot); setupTickets(bot); setupRoleMenus(bot); setupLeveling(bot); setupGiveaways(bot);
  setupSuggestions(bot); setupApplications(bot); setupTeamLists(bot); setupMisc(bot);
  bot.stop();
  return bot;
}

describe("Befehlsregistrierung", () => {
  const bot = makeBot({} as DB);
  it("alle Befehle gültig nach Discord-Limits", () => {
    const cmds = [...bot.commands.values()].map((c) => c.json);
    expect(cmds.length).toBeGreaterThan(25);
    expect(cmds.length).toBeLessThanOrEqual(100);
    const names = new Set<string>();
    const check = (opts: { name: string; description: string; options?: unknown[] }[] | undefined) => {
      for (const o of opts ?? []) {
        expect(o.name).toMatch(/^[\p{Ll}\p{N}_-]{1,32}$/u);
        expect(o.description.length).toBeGreaterThan(0);
        expect(o.description.length).toBeLessThanOrEqual(100);
        check(o.options as never);
      }
    };
    for (const c of cmds) {
      expect(names.has(c.name)).toBe(false);
      names.add(c.name);
      check([c as never]);
    }
    expect(JSON.stringify(cmds).length).toBeLessThan(8000 * cmds.length);
  });
  it("Panels für alle publizierbaren Module", async () => {
    const { MODULES } = await import("@liverylab/shared");
    for (const m of MODULES.filter((x) => x.publishable)) expect(bot.publishers.has(m.id), m.id).toBe(true);
  });
});

const d = url ? describe : describe.skip;
const G = "600000000000000001";

d("Moderation mit simulierten Discord-Objekten", () => {
  let db: DB;
  let bot: Bot;
  const sent: unknown[] = [];
  const dms: unknown[] = [];
  const timeouts: number[] = [];

  const guild = {
    id: G, name: "Testserver", ownerId: "1", memberCount: 5,
    members: { me: { roles: { highest: { comparePositionTo: () => 1 } }, permissions: { has: () => true } }, ban: vi.fn(async () => undefined), unban: vi.fn(async () => undefined), fetch: async () => null, cache: new Map() },
    channels: { cache: new Map([["600000000000000050", { isTextBased: () => true, permissionsFor: () => ({ has: () => true }), send: async (p: unknown) => { sent.push(p); return { id: "m", url: "u" }; } }]]), fetch: async () => null },
    roles: { cache: new Map() },
  };
  const user = { id: "600000000000000009", tag: "target#0001", send: async (p: unknown) => { dms.push(p); return p; }, displayAvatarURL: () => "https://cdn.discordapp.com/x.png" };
  const member = { id: user.id, user, roles: { cache: new Map(), highest: { comparePositionTo: () => -1 } }, guild, timeout: async (ms: number | null) => { if (ms) timeouts.push(ms); }, kick: vi.fn(async () => undefined) };
  guild.members.fetch = (async () => member) as never;
  Object.assign(guild.members.me, { id: "600000000000000000", guild });

  beforeAll(async () => {
    db = createPrisma(url);
    bot = makeBot(db);
    Object.defineProperty(bot.client, "user", { value: { id: "600000000000000000" } });
    await db.guild.deleteMany({ where: { id: G } });
    await db.guildCounter.deleteMany({ where: { guildId: G } });
    await db.modCase.deleteMany({ where: { guildId: G } });
    await db.guild.create({ data: { id: G, name: "Test" } });
    await db.moduleConfig.create({ data: { guildId: G, module: "moderation", enabled: true, config: {
      logChannel: "600000000000000050", dmOnAction: true, appealChannel: "600000000000000050", escalationEnabled: true,
      escalation: [{ warnings: 2, action: "timeout", durationMinutes: 10 }, { warnings: 3, action: "review", durationMinutes: 0 }],
    } } });
  });
  afterAll(async () => {
    await db.guild.deleteMany({ where: { id: G } });
    await db.modCase.deleteMany({ where: { guildId: G } });
    await db.guildCounter.deleteMany({ where: { guildId: G } });
    await db.$disconnect();
  });

  it("Verwarnung -> Fall, DM mit Einspruch-Button, Log mit Branding", async () => {
    const r = await applyAction(bot, { guild: guild as never, moderatorId: "2", user: user as never, member: member as never, type: "warn", reason: "Spam" });
    expect(r.caseNumber).toBe(1);
    expect(r.escalated).toBeUndefined();
    const dm = dms[0] as { embeds: { data: { footer: { text: string } } }[]; components: { components: { data: { custom_id: string } }[] }[] };
    expect(dm.embeds[0]!.data.footer.text).toContain("LiveryLab Community Bot");
    expect(dm.components[0]!.components[0]!.data.custom_id).toMatch(/^appeal:600000000000000001:/);
    const log = sent[0] as { embeds: { data: { title: string; footer: { text: string } } }[] };
    expect(log.embeds[0]!.data.title).toContain("Fall #1");
    expect(log.embeds[0]!.data.footer.text).toBe("LiveryLab Community Bot");
  });

  it("2. Verwarnung eskaliert zu 10-Min-Timeout, 3. zu Prüfung", async () => {
    const r2 = await applyAction(bot, { guild: guild as never, moderatorId: "2", user: user as never, member: member as never, type: "warn", reason: "Spam" });
    expect(r2.escalated).toBe("timeout");
    expect(timeouts).toContain(600_000);
    const auto = await db.modCase.findFirst({ where: { guildId: G, type: "timeout", automatic: true } });
    expect(auto?.reason).toContain("Eskalation");
    const r3 = await applyAction(bot, { guild: guild as never, moderatorId: "2", user: user as never, member: member as never, type: "warn", reason: "Spam" });
    expect(r3.escalated).toBe("review");
  });

  it("Ban mit Dauer setzt Ablaufzeit, Fallnummern fortlaufend", async () => {
    const r = await applyAction(bot, { guild: guild as never, moderatorId: "2", user: user as never, member: null, type: "ban", reason: "x", durationSec: 3600 });
    const c = await db.modCase.findUnique({ where: { guildId_caseNumber: { guildId: G, caseNumber: r.caseNumber } } });
    expect(c?.expiresAt).toBeTruthy();
    expect(guild.members.ban).toHaveBeenCalled();
    const nums = (await db.modCase.findMany({ where: { guildId: G }, orderBy: { caseNumber: "asc" } })).map((x) => x.caseNumber);
    expect(nums).toEqual(nums.map((_, k) => k + 1));
  });

  it("Logging: deaktivierte Ereignisse werden nicht gesendet, eigener Kanal schon", async () => {
    await db.moduleConfig.create({ data: { guildId: G, module: "logging", enabled: true, config: { defaultChannel: "600000000000000050", events: ["memberJoin"] } } });
    bot.config.invalidate(G);
    const before = sent.length;
    await guildLog(bot, guild as never, "messageDelete", { title: "x" });
    expect(sent.length).toBe(before);
    await guildLog(bot, guild as never, "memberJoin", { title: "y" });
    expect(sent.length).toBe(before + 1);
    await guildLog(bot, guild as never, "moderation", { title: "z", overrideChannel: "600000000000000050" });
    expect(sent.length).toBe(before + 2);
    expect(await db.logEntry.count({ where: { guildId: G } })).toBe(2);
    await db.logEntry.deleteMany({ where: { guildId: G } });
  });

  it("Gesperrter Server: Module gelten als inaktiv", async () => {
    await db.guild.update({ where: { id: G }, data: { suspended: true } });
    bot.config.invalidate(G);
    expect(await bot.mod(G, "moderation")).toBeNull();
    await db.guild.update({ where: { id: G }, data: { suspended: false } });
    bot.config.invalidate(G);
    expect(await bot.mod(G, "moderation")).not.toBeNull();
  });
});
