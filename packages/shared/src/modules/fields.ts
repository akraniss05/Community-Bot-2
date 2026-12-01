import { z } from "zod";

export type L10n = { de: string; en: string };

interface Base {
  key: string;
  label: L10n;
  help?: L10n;
  /** Nur im Expertenmodus sichtbar. */
  advanced?: boolean;
  section?: L10n;
}

export type Field =
  | (Base & { type: "boolean"; default: boolean })
  | (Base & { type: "number"; default: number; min: number; max: number; unit?: L10n; integer?: boolean })
  | (Base & { type: "string"; default: string; maxLength: number; multiline?: boolean; placeholder?: string })
  | (Base & { type: "select"; default: string; options: { value: string; label: L10n }[] })
  | (Base & { type: "multiselect"; default: string[]; options: { value: string; label: L10n }[] })
  | (Base & { type: "color"; default: string })
  | (Base & { type: "channel"; channelKind?: "text" | "voice" | "category" | "any" })
  | (Base & { type: "channels"; channelKind?: "text" | "voice" | "category" | "any"; max?: number })
  | (Base & { type: "role" })
  | (Base & { type: "roles"; max?: number })
  | (Base & { type: "stringList"; default: string[]; maxItems: number; maxLength: number })
  | (Base & { type: "list"; itemFields: Field[]; maxItems: number; itemLabel: L10n });

const snowflake = z.string().regex(/^\d{17,20}$/, "Ungültige Discord-ID");

export function fieldSchema(f: Field): z.ZodTypeAny {
  switch (f.type) {
    case "boolean": return z.boolean().default(f.default);
    case "number": {
      let n = z.number().min(f.min).max(f.max);
      if (f.integer !== false) n = n.int();
      return n.default(f.default);
    }
    case "string": return z.string().max(f.maxLength).default(f.default);
    case "select": {
      const vals = f.options.map((o) => o.value) as [string, ...string[]];
      return z.enum(vals).default(f.default);
    }
    case "multiselect": {
      const vals = f.options.map((o) => o.value) as [string, ...string[]];
      return z.array(z.enum(vals)).max(vals.length).default(f.default);
    }
    case "color": return z.string().regex(/^#[0-9a-fA-F]{6}$/).default(f.default);
    case "channel":
    case "role": return snowflake.nullable().default(null);
    case "channels":
    case "roles": return z.array(snowflake).max(f.max ?? 100).default([]);
    case "stringList": return z.array(z.string().max(f.maxLength)).max(f.maxItems).default(f.default);
    case "list": return z.array(objectSchema(f.itemFields)).max(f.maxItems).default([]);
  }
}

export function objectSchema(fields: Field[]) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) shape[f.key] = fieldSchema(f);
  return z.object(shape).strip();
}

export function fieldDefaults(fields: Field[]): Record<string, unknown> {
  return objectSchema(fields).parse({}) as Record<string, unknown>;
}

// Kurz-Helfer für Definitionen
export const l = (de: string, en: string): L10n => ({ de, en });
export const bool = (key: string, label: L10n, def = false, extra: Partial<Base> = {}): Field =>
  ({ key, label, type: "boolean", default: def, ...extra });
export const num = (key: string, label: L10n, def: number, min: number, max: number, extra: Partial<Base> & { unit?: L10n } = {}): Field =>
  ({ key, label, type: "number", default: def, min, max, ...extra });
export const str = (key: string, label: L10n, def = "", maxLength = 2000, extra: Partial<Base> & { multiline?: boolean } = {}): Field =>
  ({ key, label, type: "string", default: def, maxLength, ...extra });
export const chan = (key: string, label: L10n, channelKind: "text" | "voice" | "category" | "any" = "text", extra: Partial<Base> = {}): Field =>
  ({ key, label, type: "channel", channelKind, ...extra });
export const chans = (key: string, label: L10n, channelKind: "text" | "voice" | "category" | "any" = "any", extra: Partial<Base> = {}): Field =>
  ({ key, label, type: "channels", channelKind, ...extra });
export const role = (key: string, label: L10n, extra: Partial<Base> = {}): Field => ({ key, label, type: "role", ...extra });
export const roles = (key: string, label: L10n, extra: Partial<Base> = {}): Field => ({ key, label, type: "roles", ...extra });
export const sel = (key: string, label: L10n, def: string, options: [string, L10n][], extra: Partial<Base> = {}): Field =>
  ({ key, label, type: "select", default: def, options: options.map(([value, label]) => ({ value, label })), ...extra });
export const SECONDS = l("Sekunden", "seconds");
export const MINUTES = l("Minuten", "minutes");
