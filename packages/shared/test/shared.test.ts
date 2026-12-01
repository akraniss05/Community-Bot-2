import { describe, expect, it } from "vitest";
import {
  AutoModEngine, brandedFooter, brandedText, BRAND_NAME, canAssignGlobalRole, containsBlockedWord, drawWinners,
  escalationFor, isPhishing, levelFromXp, MODULES, moduleDefaults, NukeDetector, parseDuration, RaidDetector,
  renderTemplate, resolveGuildLevel, safeModuleConfig, t, totalXpForLevel, validateEmbed, validateModuleConfig,
  wildcardMatch, neutralizeMassMentions, collectReferences, MODULE_MAP,
} from "../src";

describe("branding", () => {
  it("hält Branding im Footer immer", () => {
    expect(brandedFooter()).toBe(BRAND_NAME);
    expect(brandedFooter("Mein Server")).toBe(`Mein Server • ${BRAND_NAME}`);
    expect(brandedFooter(`Hack • ${BRAND_NAME}`)).toBe(`Hack • ${BRAND_NAME}`);
    expect(brandedFooter("x".repeat(3000)).length).toBeLessThanOrEqual(2048);
    expect(brandedFooter("x".repeat(3000))).not.toContain(BRAND_NAME); // Hinweis: zu lang -> abgeschnitten
  });
  it("Textnachrichten mit Branding, max 2000", () => {
    const s = brandedText("a".repeat(2500));
    expect(s.length).toBeLessThanOrEqual(2000);
    expect(s.endsWith(BRAND_NAME)).toBe(true);
  });
});

describe("duration", () => {
  it("parst gültige Dauern", () => {
    expect(parseDuration("10m")).toBe(600);
    expect(parseDuration("1h30m")).toBe(5400);
    expect(parseDuration("2d")).toBe(172800);
  });
  it("lehnt ungültige ab", () => {
    expect(parseDuration("abc")).toBeNull();
    expect(parseDuration("10x")).toBeNull();
    expect(parseDuration("")).toBeNull();
  });
});

describe("templates", () => {
  it("ersetzt Variablen, lässt unbekannte stehen", () => {
    expect(renderTemplate("Hi {user} auf {server} {foo}", { user: "<@1>", server: "X" })).toBe("Hi <@1> auf X {foo}");
  });
  it("neutralisiert Mass-Mentions", () => {
    expect(neutralizeMassMentions("@everyone hi")).not.toMatch(/@everyone/);
  });
  it("i18n mit Fallback", () => {
    expect(t("en", "mod.purged", { count: 5 })).toBe("Deleted 5 messages.");
    expect(t("xx", "mod.purged", { count: 5 })).toBe("5 Nachrichten gelöscht.");
  });
});

describe("module configs", () => {
  it("alle Module haben gültige Defaults", () => {
    for (const m of MODULES) expect(() => moduleDefaults(m.id)).not.toThrow();
  });
  it("validiert streng", () => {
    expect(() => validateModuleConfig("moderation", { warnExpiryDays: -1 })).toThrow();
    expect(() => validateModuleConfig("moderation", { logChannel: "abc" })).toThrow();
    const ok = validateModuleConfig("moderation", { logChannel: "123456789012345678" });
    expect(ok.logChannel).toBe("123456789012345678");
    expect(ok.escalation).toEqual([]);
  });
  it("repariert kaputte Configs feldweise", () => {
    const c = safeModuleConfig("antiraid", { joinThreshold: "kaputt", joinWindowSeconds: 30 });
    expect(c.joinThreshold).toBe(10);
    expect(c.joinWindowSeconds).toBe(30);
  });
  it("entfernt unbekannte Felder", () => {
    const c = validateModuleConfig("afk", { changeNickname: false, evil: "x" });
    expect(c).toEqual({ changeNickname: false });
  });
  it("sammelt Referenzen inkl. Listen", () => {
    const cfg = validateModuleConfig("leveling", { levelRoles: [{ level: 5, role: "111111111111111111" }], noXpChannels: ["222222222222222222"] });
    const refs = collectReferences(MODULE_MAP.get("leveling")!.fields, cfg);
    expect([...refs.roles]).toContain("111111111111111111");
    expect([...refs.channels]).toContain("222222222222222222");
  });
});

describe("automod", () => {
  const base = { guildId: "g", channelId: "c", authorId: "u", roleIds: [], mentionCount: 0, mentionsEveryone: false, attachmentNames: [], isWebhook: false };
  const rule = (type: string, extra: Record<string, unknown> = {}) => ({
    name: type, enabled: true, priority: 50, type, threshold: 3, windowSeconds: 5, words: [], actions: ["delete"],
    timeoutMinutes: 5, exemptRoles: [], exemptChannels: [], message: "", logChannel: null, ...extra,
  });
  it("erkennt Spam im Zeitfenster", () => {
    const e = new AutoModEngine();
    const cfg = { rules: [rule("spam")], exemptRoles: [], exemptChannels: [] };
    expect(e.check(cfg, { ...base, content: "a", timestamp: 1000 })).toHaveLength(0);
    expect(e.check(cfg, { ...base, content: "b", timestamp: 2000 })).toHaveLength(0);
    expect(e.check(cfg, { ...base, content: "c", timestamp: 3000 })).toHaveLength(1);
    expect(e.check(cfg, { ...base, content: "d", timestamp: 60000 })).toHaveLength(0);
  });
  it("respektiert Ausnahmen", () => {
    const e = new AutoModEngine();
    const cfg = { rules: [rule("invites", { exemptRoles: ["r"] })], exemptRoles: [], exemptChannels: [] };
    expect(e.check(cfg, { ...base, content: "discord.gg/abc", timestamp: 1 })).toHaveLength(1);
    expect(e.check(cfg, { ...base, roleIds: ["r"], content: "discord.gg/abc", timestamp: 2 })).toHaveLength(0);
  });
  it("Links mit Allowlist", () => {
    const e = new AutoModEngine();
    const cfg = { rules: [rule("links", { words: ["youtube.com"] })], exemptRoles: [], exemptChannels: [] };
    expect(e.check(cfg, { ...base, content: "https://www.youtube.com/watch", timestamp: 1 })).toHaveLength(0);
    expect(e.check(cfg, { ...base, content: "https://evil.example/x", timestamp: 2 })).toHaveLength(1);
  });
  it("Caps-Prozent", () => {
    const e = new AutoModEngine();
    const cfg = { rules: [rule("caps", { threshold: 70 })], exemptRoles: [], exemptChannels: [] };
    expect(e.check(cfg, { ...base, content: "DAS IST ALLES GROSS", timestamp: 1 })).toHaveLength(1);
    expect(e.check(cfg, { ...base, content: "Das ist normal geschrieben", timestamp: 2 })).toHaveLength(0);
  });
  it("Wortfilter mit Leetspeak und Wildcard", () => {
    expect(containsBlockedWord("du b1st ein Idi0t", ["idiot"])).toBe("idiot");
    expect(containsBlockedWord("spammer123", ["spam*"])).toBe("spam*");
    expect(containsBlockedWord("Klassenzimmer", ["ass"])).toBeNull();
  });
  it("Phishing", () => {
    expect(isPhishing("Free Nitro: https://dlscord-gift.com/x")).toBe(true);
    expect(isPhishing("https://discord.com/channels/1")).toBe(false);
    expect(isPhishing("https://steamcommunlty.ru/trade")).toBe(true);
  });
  it("räumt Speicher auf", () => {
    const e = new AutoModEngine();
    e.check({ rules: [] }, { ...base, content: "x", timestamp: 0 });
    expect(e.size).toBe(1);
    e.cleanup(10 * 3_600_000);
    expect(e.size).toBe(0);
  });
});

describe("escalation", () => {
  const steps = [
    { warnings: 2, action: "timeout" as const, durationMinutes: 10 },
    { warnings: 3, action: "timeout" as const, durationMinutes: 60 },
    { warnings: 5, action: "review" as const, durationMinutes: 0 },
  ];
  it("wählt korrekte Stufe", () => {
    expect(escalationFor(steps, 1)).toBeNull();
    expect(escalationFor(steps, 2)?.durationMinutes).toBe(10);
    expect(escalationFor(steps, 4)).toBeNull();
    expect(escalationFor(steps, 5)?.action).toBe("review");
    expect(escalationFor(steps, 9)?.action).toBe("review");
  });
});

describe("anti-raid / anti-nuke", () => {
  const cfg = { joinThreshold: 3, joinWindowSeconds: 10, minAccountAgeDays: 7, suspiciousNames: ["*free*nitro*"], autoResetMinutes: 5 };
  it("löst Raid erst bei Schwelle aus, einmalig", () => {
    const d = new RaidDetector();
    const m = { accountCreatedAt: 0, username: "a", displayName: "a" };
    const now = 365 * 86_400_000;
    expect(d.assess("g", cfg, m, now).raidTriggered).toBe(false);
    expect(d.assess("g", cfg, m, now + 1).raidTriggered).toBe(false);
    const third = d.assess("g", cfg, m, now + 2);
    expect(third.raidTriggered).toBe(true);
    expect(d.assess("g", cfg, m, now + 3).raidTriggered).toBe(false);
    expect(d.isRaid("g", now + 3)).toBe(true);
    expect(d.isRaid("g", now + 10 * 60_000)).toBe(false);
  });
  it("junge Accounts + Namensmuster", () => {
    const d = new RaidDetector();
    const now = 100 * 86_400_000;
    const r = d.assess("g", cfg, { accountCreatedAt: now - 86_400_000, username: "getfreenitro", displayName: "x" }, now);
    expect(r.youngAccount).toBe(true);
    expect(r.suspiciousName).toBe(true);
    expect(wildcardMatch("bot", "MegaBot99")).toBe(true);
  });
  it("Nuke-Grenzwert genau einmal", () => {
    const n = new NukeDetector();
    expect(n.record("g", "u", "channelDelete", 3, 60, 0).triggered).toBe(false);
    expect(n.record("g", "u", "channelDelete", 3, 60, 1).triggered).toBe(false);
    expect(n.record("g", "u", "channelDelete", 3, 60, 2).triggered).toBe(true);
    expect(n.record("g", "u", "channelDelete", 3, 60, 3).triggered).toBe(false);
    expect(n.record("g", "other", "channelDelete", 3, 60, 3).count).toBe(1);
  });
});

describe("xp + giveaways + embeds", () => {
  it("Levelberechnung konsistent", () => {
    expect(levelFromXp(0).level).toBe(0);
    expect(levelFromXp(99).level).toBe(0);
    expect(levelFromXp(100).level).toBe(1);
    for (const l of [1, 5, 20]) expect(levelFromXp(totalXpForLevel(l)).level).toBe(l);
  });
  it("Ziehung ohne Doppelgewinner, respektiert Ausschluss", () => {
    const entrants = [{ userId: "a", entries: 1 }, { userId: "b", entries: 5 }, { userId: "c", entries: 1 }];
    for (let i = 0; i < 50; i++) {
      const w = drawWinners(entrants, 2, ["c"]);
      expect(w).toHaveLength(2);
      expect(new Set(w).size).toBe(2);
      expect(w).not.toContain("c");
    }
    expect(drawWinners([], 3)).toEqual([]);
  });
  it("Gewichtung wirkt", () => {
    let b = 0;
    for (let i = 0; i < 2000; i++) if (drawWinners([{ userId: "a", entries: 1 }, { userId: "b", entries: 9 }], 1)[0] === "b") b++;
    expect(b).toBeGreaterThan(1600);
  });
  it("Discord-Limits", () => {
    expect(validateEmbed({ title: "x".repeat(300) })).toContain("Titel > 256 Zeichen");
    expect(validateEmbed({})).toContain("Embed ist leer");
    expect(validateEmbed({ title: "ok", description: "ok" })).toEqual([]);
  });
});

describe("permissions", () => {
  it("Serverebenen", () => {
    expect(resolveGuildLevel({ isOwner: true, permissions: "0" })).toBe("OWNER");
    expect(resolveGuildLevel({ isOwner: false, permissions: "8" })).toBe("ADMIN");
    expect(resolveGuildLevel({ isOwner: false, permissions: "32" })).toBe("MANAGER");
    expect(resolveGuildLevel({ isOwner: false, permissions: "0", memberRoleIds: ["r"], general: { dashboardModerators: ["r"] } })).toBe("MODERATOR");
    expect(resolveGuildLevel({ isOwner: false, permissions: "0" })).toBe("NONE");
  });
  it("keine Privilegieneskalation", () => {
    expect(canAssignGlobalRole("ADMIN", "USER", "SUPER_ADMIN")).toBe(false);
    expect(canAssignGlobalRole("ADMIN", "USER", "SUPPORT")).toBe(true);
    expect(canAssignGlobalRole("SUPER_ADMIN", "OWNER", "USER")).toBe(false);
    expect(canAssignGlobalRole("OWNER", "USER", "OWNER")).toBe(false);
    expect(canAssignGlobalRole("ADMIN", "ADMIN", "USER")).toBe(false);
  });
});
