import { z } from "zod";
import { MODULE_MAP, MODULES } from "./definitions";
import { objectSchema, type Field } from "./fields";

export * from "./definitions";
export * from "./fields";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ModuleConfig = Record<string, any>;

const schemaCache = new Map<string, z.ZodTypeAny>();

export function moduleSchema(id: string): z.ZodTypeAny {
  const cached = schemaCache.get(id);
  if (cached) return cached;
  const def = MODULE_MAP.get(id);
  if (!def) throw new Error(`Unknown module ${id}`);
  const s = objectSchema(def.fields);
  schemaCache.set(id, s);
  return s;
}

/** Strikte Validierung (API). Wirft ZodError. */
export function validateModuleConfig(id: string, input: unknown): ModuleConfig {
  return moduleSchema(id).parse(input) as ModuleConfig;
}

/** Tolerant (Bot): ungültige/alte Werte -> Defaults, Bot läuft weiter. */
export function safeModuleConfig(id: string, input: unknown): ModuleConfig {
  const s = moduleSchema(id);
  const r = s.safeParse(input ?? {});
  if (r.success) return r.data as ModuleConfig;
  // Feldweise reparieren
  const def = MODULE_MAP.get(id)!;
  const obj = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const f of def.fields) {
    const fs = objectSchema([f]).safeParse({ [f.key]: obj[f.key] });
    out[f.key] = fs.success ? (fs.data as Record<string, unknown>)[f.key] : (objectSchema([f]).parse({}) as Record<string, unknown>)[f.key];
  }
  return out;
}

export function moduleDefaults(id: string): ModuleConfig {
  return moduleSchema(id).parse({}) as ModuleConfig;
}

export function isPublicModule(id: string) {
  return MODULE_MAP.has(id);
}

/** Alle Rollen-/Kanal-IDs einer Konfiguration (für Prüfung auf gelöschte Objekte). */
export function collectReferences(fields: Field[], cfg: ModuleConfig, out = { roles: new Set<string>(), channels: new Set<string>() }) {
  for (const f of fields) {
    const v = cfg[f.key];
    if (v == null) continue;
    if (f.type === "role" && typeof v === "string") out.roles.add(v);
    if (f.type === "roles" && Array.isArray(v)) v.forEach((x: string) => out.roles.add(x));
    if (f.type === "channel" && typeof v === "string") out.channels.add(v);
    if (f.type === "channels" && Array.isArray(v)) v.forEach((x: string) => out.channels.add(x));
    if (f.type === "list" && Array.isArray(v)) v.forEach((item: ModuleConfig) => collectReferences(f.itemFields, item, out));
  }
  return out;
}

export const MODULE_COUNT = MODULES.length;
