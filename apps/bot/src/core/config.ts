import { loadGuildModules, type DB, type ResolvedModule } from "@liverylab/database";

export interface GuildConfig { modules: Map<string, ResolvedModule>; suspended: boolean; loadedAt: number }

/**
 * Konfigurations-Cache pro Server. Invalidierung per Redis-Event;
 * ohne Redis läuft der Cache nach maxAge ab (Polling-Fallback).
 */
export class ConfigCache {
  private cache = new Map<string, GuildConfig>();
  private loading = new Map<string, Promise<GuildConfig>>();
  maxAgeMs = 5 * 60_000;

  constructor(private db: DB) {}

  async get(guildId: string): Promise<GuildConfig> {
    const c = this.cache.get(guildId);
    if (c && Date.now() - c.loadedAt < this.maxAgeMs) return c;
    const pending = this.loading.get(guildId);
    if (pending) return pending;
    const p = (async () => {
      const [modules, guild] = await Promise.all([loadGuildModules(this.db, guildId), this.db.guild.findUnique({ where: { id: guildId }, select: { suspended: true } })]);
      const v = { modules, suspended: guild?.suspended ?? false, loadedAt: Date.now() };
      this.cache.set(guildId, v);
      return v;
    })().finally(() => this.loading.delete(guildId));
    this.loading.set(guildId, p);
    return p;
  }

  invalidate(guildId: string) { this.cache.delete(guildId); }
  clear() { this.cache.clear(); }
  get size() { return this.cache.size; }
}
