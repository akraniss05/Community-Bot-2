import { incrementStats, type DB } from "@liverylab/database";
import { log } from "./logger";

type Field = "joins" | "leaves" | "messages" | "voiceMinutes" | "cases" | "tickets" | "verifications" | "securityEvents" | "boosts";

/** Sammelt Zähler im Speicher und schreibt gebündelt (Batching) in die DB. */
export class Stats {
  private pending = new Map<string, Partial<Record<Field, number>>>();
  private hourly = new Map<string, number>();
  private memberCounts = new Map<string, number>();
  constructor(private db: DB) {}

  inc(guildId: string, field: Field, n = 1) {
    const p = this.pending.get(guildId) ?? {};
    p[field] = (p[field] ?? 0) + n;
    this.pending.set(guildId, p);
    if (field === "messages") {
      const d = new Date();
      const k = `${guildId}:${d.getUTCDay()}:${d.getUTCHours()}`;
      this.hourly.set(k, (this.hourly.get(k) ?? 0) + n);
    }
  }
  memberCount(guildId: string, n: number) { this.memberCounts.set(guildId, n); }
  command(_guildId: string, _name: string, _userId: string) { /* Befehlszählung erfolgt über Logs */ }

  async flush() {
    const batch = this.pending; this.pending = new Map();
    const hourly = this.hourly; this.hourly = new Map();
    const counts = this.memberCounts; this.memberCounts = new Map();
    const guilds = new Set([...batch.keys(), ...counts.keys()]);
    for (const g of guilds) {
      await incrementStats(this.db, g, batch.get(g) ?? {}, counts.get(g)).catch((e) => log.warn("Stats flush", e));
    }
    for (const [k, n] of hourly) {
      const [guildId, weekday, hour] = k.split(":");
      await this.db.statHourly.upsert({
        where: { guildId_weekday_hour: { guildId: guildId!, weekday: Number(weekday), hour: Number(hour) } },
        create: { guildId: guildId!, weekday: Number(weekday), hour: Number(hour), messages: n },
        update: { messages: { increment: n } },
      }).catch(() => undefined);
    }
  }
}
