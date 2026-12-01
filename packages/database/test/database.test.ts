/**
 * Integrationstest gegen echte PostgreSQL (TEST_DATABASE_URL).
 * Prüft Migration <-> Prisma-Client und zentrale Helfer. Ohne DB: übersprungen.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { audit, createPrisma, incrementStats, loadGuildModules, nextCounter, type DB } from "../src";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;
const G = "900000000000000001";

d("database (postgres)", () => {
  let db: DB;
  beforeAll(async () => {
    db = createPrisma(url);
    await db.guild.deleteMany({ where: { id: G } });
    await db.guildCounter.deleteMany({ where: { guildId: G } });
    await db.guild.create({ data: { id: G, name: "Test" } });
  });
  afterAll(async () => {
    await db.guild.deleteMany({ where: { id: G } });
    await db.$disconnect();
  });

  it("Zähler atomar und parallel eindeutig", async () => {
    const nums = await Promise.all(Array.from({ length: 20 }, () => nextCounter(db, G, "case")));
    expect(new Set(nums).size).toBe(20);
    expect(Math.max(...nums)).toBe(20);
  });

  it("Module mit Defaults und tolerantem Parsing", async () => {
    await db.moduleConfig.create({ data: { guildId: G, module: "antiraid", enabled: true, config: { joinThreshold: "kaputt" } } });
    const m = await loadGuildModules(db, G);
    expect(m.get("antiraid")!.enabled).toBe(true);
    expect(m.get("antiraid")!.config.joinThreshold).toBe(10);
    expect(m.get("general")!.enabled).toBe(true);
    expect(m.get("tickets")!.enabled).toBe(false);
  });

  it("alle Modelle schreib-/lesbar (Migration passt zum Client)", async () => {
    const u = await db.user.create({ data: { discordId: "910000000000000001", username: "t" } });
    await db.session.create({ data: { id: "h" + Date.now(), userId: u.id, expiresAt: new Date(Date.now() + 1000) } });
    await db.accessLog.create({ data: { userId: u.id, action: "login" } });
    const c = await db.modCase.create({ data: { guildId: G, caseNumber: 1, type: "warn", userId: "1", moderatorId: "2", evidence: ["https://x"] } });
    await db.appeal.create({ data: { guildId: G, caseId: c.id, userId: "1", content: "bitte" } });
    await db.modNote.create({ data: { guildId: G, userId: "1", authorId: "2", content: "n" } });
    await db.ticket.create({ data: { guildId: G, number: 1, channelId: "c" + Date.now(), ownerId: "1", category: "A", answers: { q: "a" } } });
    await db.ticketBlacklist.create({ data: { guildId: G, userId: "1", reason: "r", createdBy: "2" } });
    await db.tempVoiceChannel.create({ data: { channelId: "v" + Date.now(), guildId: G, ownerId: "1", creatorId: "x" } });
    await db.memberXp.create({ data: { guildId: G, userId: "1", xp: 10 } });
    const ga = await db.giveaway.create({ data: { guildId: G, channelId: "c", prize: "P", hostId: "1", endsAt: new Date(), requiredRoles: ["r"] } });
    await db.giveawayEntry.create({ data: { giveawayId: ga.id, userId: "1", entries: 2 } });
    const s = await db.suggestion.create({ data: { guildId: G, number: 1, authorId: "1", content: "x", channelId: "c" } });
    await db.suggestionVote.create({ data: { suggestionId: s.id, userId: "1", value: 1 } });
    await db.application.create({ data: { guildId: G, form: "Mod", userId: "1", answers: ["a"] } });
    await db.securityEvent.create({ data: { guildId: G, type: "raid", details: { n: 1 } } });
    await db.quarantine.create({ data: { guildId: G, userId: "1", reason: "r", previousRoles: ["a"] } });
    await db.logEntry.create({ data: { guildId: G, event: "memberJoin", summary: "s" } });
    await incrementStats(db, G, { joins: 2, messages: 3 }, 50);
    await incrementStats(db, G, { joins: 1 });
    await db.statHourly.create({ data: { guildId: G, weekday: 1, hour: 2, messages: 1 } });
    await db.afk.create({ data: { guildId: G, userId: "1", reason: "r" } });
    await db.birthday.create({ data: { guildId: G, userId: "1", day: 1, month: 2 } });
    await db.starboardEntry.create({ data: { guildId: G, messageId: "m", count: 3 } });
    await db.countingState.create({ data: { guildId: G, current: 3 } });
    await db.scheduledState.create({ data: { guildId: G, key: "k", lastSentAt: new Date() } });
    await db.verificationState.create({ data: { guildId: G, userId: "1", attempts: 1 } });
    await db.tempRole.create({ data: { guildId: G, userId: "1", roleId: "r", expiresAt: new Date() } });
    await db.memberSeen.create({ data: { guildId: G, userId: "1" } });
    await db.commandCooldown.create({ data: { guildId: G, key: "k", userId: "1", until: new Date() } });
    await db.backupRecord.create({ data: { guildId: G, kind: "guild-config", fileName: "f", sizeBytes: 1, checksum: "c", createdBy: "1" } });
    await db.systemSetting.upsert({ where: { key: "test" }, create: { key: "test", value: { a: 1 } }, update: { value: { a: 1 } } });
    await db.configHistory.create({ data: { guildId: G, module: "x", version: 1, enabled: true, config: {}, changedBy: "1" } });
    await audit(db, { guildId: G, actorId: "1", action: "test", details: { ok: true } });

    const stat = await db.statDaily.findFirst({ where: { guildId: G } });
    expect(stat?.joins).toBe(3);
    expect(stat?.memberCount).toBe(50);

    // Cascade
    await db.user.delete({ where: { id: u.id } });
    expect(await db.session.count({ where: { userId: u.id } })).toBe(0);
    for (const t of ["modCase", "modNote", "ticket", "ticketBlacklist", "tempVoiceChannel", "memberXp", "giveaway", "suggestion", "application", "securityEvent", "quarantine", "logEntry", "statDaily", "statHourly", "afk", "birthday", "starboardEntry", "countingState", "scheduledState", "verificationState", "tempRole", "memberSeen", "commandCooldown", "backupRecord", "configHistory", "auditLog"] as const) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (db as any)[t].deleteMany({ where: { guildId: G } });
    }
    await db.systemSetting.delete({ where: { key: "test" } });
  });
});
