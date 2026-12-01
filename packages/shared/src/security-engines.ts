/** Gleitendes Zeitfenster pro Schlüssel. Pure, Zeit injizierbar. */
export class SlidingWindowCounter {
  private map = new Map<string, number[]>();
  constructor(private maxPerKey = 500) {}

  hit(key: string, windowMs: number, now = Date.now()): number {
    const arr = (this.map.get(key) ?? []).filter((t) => now - t < windowMs);
    arr.push(now);
    while (arr.length > this.maxPerKey) arr.shift();
    this.map.set(key, arr);
    return arr.length;
  }

  count(key: string, windowMs: number, now = Date.now()): number {
    return (this.map.get(key) ?? []).filter((t) => now - t < windowMs).length;
  }

  reset(key: string) { this.map.delete(key); }

  cleanup(maxAgeMs: number, now = Date.now()) {
    for (const [k, arr] of this.map) {
      const kept = arr.filter((t) => now - t < maxAgeMs);
      if (kept.length) this.map.set(k, kept); else this.map.delete(k);
    }
  }

  get size() { return this.map.size; }
}

export function wildcardMatch(pattern: string, value: string): boolean {
  const esc = pattern.toLowerCase().replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${esc}$`).test(value.toLowerCase()) || (!pattern.includes("*") && value.toLowerCase().includes(pattern.toLowerCase()));
}

export interface JoinAssessment {
  raidTriggered: boolean;
  inRaidMode: boolean;
  youngAccount: boolean;
  suspiciousName: boolean;
  joinsInWindow: number;
}

/** Anti-Raid-Logik. Konservativ: Raid-Modus nur bei Schwelle. */
export class RaidDetector {
  private joins = new SlidingWindowCounter(1000);
  private raidUntil = new Map<string, number>();

  assess(
    guildId: string,
    cfg: { joinThreshold: number; joinWindowSeconds: number; minAccountAgeDays: number; suspiciousNames: string[]; autoResetMinutes: number },
    member: { accountCreatedAt: number; username: string; displayName: string },
    now = Date.now(),
  ): JoinAssessment {
    const n = this.joins.hit(guildId, cfg.joinWindowSeconds * 1000, now);
    let raidTriggered = false;
    if (n >= cfg.joinThreshold && !this.isRaid(guildId, now)) {
      raidTriggered = true;
    }
    if (n >= cfg.joinThreshold) this.raidUntil.set(guildId, now + cfg.autoResetMinutes * 60_000);
    const ageDays = (now - member.accountCreatedAt) / 86_400_000;
    return {
      raidTriggered,
      inRaidMode: this.isRaid(guildId, now),
      youngAccount: cfg.minAccountAgeDays > 0 && ageDays < cfg.minAccountAgeDays,
      suspiciousName: cfg.suspiciousNames.some((p) => wildcardMatch(p, member.username) || wildcardMatch(p, member.displayName)),
      joinsInWindow: n,
    };
  }

  isRaid(guildId: string, now = Date.now()) {
    const u = this.raidUntil.get(guildId);
    if (!u) return false;
    if (now > u) { this.raidUntil.delete(guildId); return false; }
    return true;
  }

  endRaid(guildId: string) { this.raidUntil.delete(guildId); this.joins.reset(guildId); }
  startRaid(guildId: string, minutes: number, now = Date.now()) { this.raidUntil.set(guildId, now + minutes * 60_000); }
  cleanup(now = Date.now()) { this.joins.cleanup(3_600_000, now); }
}

export type NukeAction = "channelDelete" | "channelCreate" | "roleDelete" | "roleUpdate" | "ban" | "kick" | "webhookCreate" | "botAdd";

export class NukeDetector {
  private counter = new SlidingWindowCounter(200);
  /** true, wenn Grenzwert erreicht (genau beim Überschreiten einmal). */
  record(guildId: string, executorId: string, action: NukeAction, limit: number, windowSeconds: number, now = Date.now()) {
    const n = this.counter.hit(`${guildId}:${executorId}:${action}`, windowSeconds * 1000, now);
    return { count: n, triggered: n === limit };
  }
  cleanup(now = Date.now()) { this.counter.cleanup(3_600_000, now); }
}
