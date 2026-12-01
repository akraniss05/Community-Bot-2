import { PrismaPg } from "@prisma/adapter-pg";
import { MODULE_MAP, moduleDefaults, safeModuleConfig, type ModuleConfig } from "@liverylab/shared";
import { Prisma, PrismaClient } from "./generated/client";

export * from "./generated/client";
export { Prisma };

let client: PrismaClient | undefined;

export function createPrisma(url = process.env.DATABASE_URL): PrismaClient {
  if (!url) throw new Error("DATABASE_URL fehlt");
  const adapter = new PrismaPg({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX ?? 10) });
  return new PrismaClient({ adapter });
}

export function getPrisma(): PrismaClient {
  client ??= createPrisma();
  return client;
}

export type DB = PrismaClient;

/** Atomarer Zähler pro Server (Fallnummern, Ticketnummern …). */
export async function nextCounter(db: DB, guildId: string, key: string): Promise<number> {
  const rows = await db.$queryRaw<{ value: number }[]>`
    INSERT INTO "GuildCounter" ("guildId", "key", "value") VALUES (${guildId}, ${key}, 1)
    ON CONFLICT ("guildId", "key") DO UPDATE SET "value" = "GuildCounter"."value" + 1
    RETURNING "value"`;
  return rows[0]!.value;
}

export interface ResolvedModule { enabled: boolean; config: ModuleConfig; version: number }

/** Alle Module eines Servers mit Defaults (tolerant). */
export async function loadGuildModules(db: DB, guildId: string): Promise<Map<string, ResolvedModule>> {
  const rows = await db.moduleConfig.findMany({ where: { guildId } });
  const byId = new Map(rows.map((r) => [r.module, r]));
  const out = new Map<string, ResolvedModule>();
  for (const [id, def] of MODULE_MAP) {
    const r = byId.get(id);
    out.set(id, {
      enabled: def.alwaysOn ? true : r ? r.enabled : def.defaultEnabled,
      config: r ? safeModuleConfig(id, r.config) : moduleDefaults(id),
      version: r?.version ?? 0,
    });
  }
  return out;
}

export async function ensureGuild(db: DB, g: { id: string; name: string; icon?: string | null; ownerId?: string | null; memberCount?: number }) {
  return db.guild.upsert({
    where: { id: g.id },
    create: { id: g.id, name: g.name, icon: g.icon ?? null, ownerId: g.ownerId ?? null, memberCount: g.memberCount ?? 0 },
    update: { name: g.name, icon: g.icon ?? null, ownerId: g.ownerId ?? null, memberCount: g.memberCount ?? 0, botPresent: true, leftAt: null },
  });
}

export const today = (d = new Date()) => d.toISOString().slice(0, 10);

type StatField = "joins" | "leaves" | "messages" | "voiceMinutes" | "cases" | "tickets" | "verifications" | "securityEvents" | "boosts";

/** Tagesstatistik erhöhen (Batching im Bot). */
export async function incrementStats(db: DB, guildId: string, values: Partial<Record<StatField, number>>, memberCount?: number) {
  const date = today();
  const inc = Object.fromEntries(Object.entries(values).filter(([, v]) => v).map(([k, v]) => [k, { increment: v! }]));
  const set = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v ?? 0]));
  await db.statDaily.upsert({
    where: { guildId_date: { guildId, date } },
    create: { guildId, date, ...set, memberCount: memberCount ?? 0 },
    update: { ...inc, ...(memberCount !== undefined ? { memberCount } : {}) },
  });
}

export async function audit(db: DB, entry: { guildId?: string | null; actorId: string; action: string; target?: string | null; details?: unknown }) {
  await db.auditLog.create({
    data: {
      guildId: entry.guildId ?? null, actorId: entry.actorId, action: entry.action, target: entry.target ?? null,
      details: entry.details === undefined ? Prisma.JsonNull : (entry.details as Prisma.InputJsonValue),
    },
  });
}
