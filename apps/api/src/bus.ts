import { Redis } from "ioredis";
import { ACTION_RESULT_PREFIX, BOT_STATUS_KEY, CHANNEL_ACTIONS, CHANNEL_CONFIG, type ActionEvent, type ConfigEvent } from "@liverylab/shared";

export interface ActionResult { ok: boolean; error?: string; data?: unknown }

export interface Bus {
  publishConfig(e: ConfigEvent): Promise<void>;
  /** Sendet Aktion an Bot, wartet auf Ergebnis (Timeout => ok:false). */
  action(e: ActionEvent, timeoutMs?: number): Promise<ActionResult>;
  botStatus(): Promise<Record<string, unknown> | null>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

export class RedisBus implements Bus {
  private r: Redis;
  constructor(url: string) {
    this.r = new Redis(url, { maxRetriesPerRequest: 2, connectTimeout: 10000, commandTimeout: 5000, lazyConnect: false, enableOfflineQueue: true });
    this.r.on("error", () => { /* ioredis verbindet automatisch neu */ });
  }
  async publishConfig(e: ConfigEvent) { await this.r.publish(CHANNEL_CONFIG, JSON.stringify(e)); }
  async action(e: ActionEvent, timeoutMs = 10_000): Promise<ActionResult> {
    const receivers = await this.r.publish(CHANNEL_ACTIONS, JSON.stringify(e));
    if (receivers === 0) return { ok: false, error: "Bot ist offline" };
    const key = ACTION_RESULT_PREFIX + e.requestId;
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const v = await this.r.get(key);
      if (v) { await this.r.del(key); return JSON.parse(v) as ActionResult; }
      await new Promise((r) => setTimeout(r, 250));
    }
    return { ok: false, error: "Zeitüberschreitung – Bot hat nicht geantwortet" };
  }
  async botStatus() {
    const v = await this.r.get(BOT_STATUS_KEY);
    return v ? (JSON.parse(v) as Record<string, unknown>) : null;
  }
  async ping() { try { return (await this.r.ping()) === "PONG"; } catch { return false; } }
  async close() { this.r.disconnect(); }
}

/** Ohne Redis: Konfiguration wird vom Bot per Polling geladen, Aktionen nicht möglich. */
export class MemoryBus implements Bus {
  configEvents: ConfigEvent[] = [];
  actions: ActionEvent[] = [];
  respond: (e: ActionEvent) => ActionResult = () => ({ ok: false, error: "Redis nicht konfiguriert" });
  async publishConfig(e: ConfigEvent) { this.configEvents.push(e); }
  async action(e: ActionEvent) { this.actions.push(e); return this.respond(e); }
  async botStatus() { return null; }
  async ping() { return false; }
  async close() {}
}
