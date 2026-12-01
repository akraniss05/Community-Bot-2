/** Kryptografisch sicherer Integer in [min, max). Browser + Node. */
export function randomInt(min: number, max?: number): number {
  if (max === undefined) { max = min; min = 0; }
  const range = max - min;
  if (range <= 0 || range > 2 ** 32) throw new RangeError("invalid range");
  const limit = Math.floor(2 ** 32 / range) * range;
  const buf = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(buf); } while (buf[0]! >= limit);
  return min + (buf[0]! % range);
}

// ---------- Eskalation ----------
export interface EscalationStep { warnings: number; action: "timeout" | "kick" | "ban" | "review"; durationMinutes: number }

/** Stufe für aktuelle Anzahl aktiver Verwarnungen. Exakter Treffer, sonst höchste Stufe falls überschritten. */
export function escalationFor(steps: EscalationStep[], activeWarnings: number): EscalationStep | null {
  if (!steps.length || activeWarnings < 1) return null;
  const sorted = [...steps].sort((a, b) => a.warnings - b.warnings);
  const exact = sorted.find((s) => s.warnings === activeWarnings);
  if (exact) return exact;
  const last = sorted[sorted.length - 1]!;
  return activeWarnings > last.warnings ? last : null;
}

// ---------- XP ----------
/** XP von Level l nach l+1 (MEE6-ähnlich). */
export const xpToNext = (level: number) => 5 * level * level + 50 * level + 100;

export function levelFromXp(total: number): { level: number; current: number; needed: number } {
  let level = 0;
  let rest = Math.max(0, Math.floor(total));
  while (rest >= xpToNext(level) && level < 10_000) { rest -= xpToNext(level); level++; }
  return { level, current: rest, needed: xpToNext(level) };
}

export function totalXpForLevel(level: number) {
  let t = 0;
  for (let i = 0; i < level; i++) t += xpToNext(i);
  return t;
}

export function rollXp(min: number, max: number, percent = 100, rng: (a: number, b: number) => number = (a, b) => randomInt(a, b)): number {
  const lo = Math.min(min, max), hi = Math.max(min, max);
  const base = lo === hi ? lo : rng(lo, hi + 1);
  return Math.round((base * percent) / 100);
}

// ---------- Giveaway ----------
export interface GiveawayEntrant { userId: string; entries: number }

/**
 * Gewichtete Ziehung ohne Zurücklegen, kryptografisch zufällig.
 * Ergebnis inkl. Pool-Größe wird gespeichert => nachvollziehbar.
 */
export function drawWinners(entrants: GiveawayEntrant[], count: number, exclude: string[] = [], rng: (max: number) => number = (m) => randomInt(m)): string[] {
  const pool = entrants.filter((e) => e.entries > 0 && !exclude.includes(e.userId)).map((e) => ({ ...e }));
  const winners: string[] = [];
  while (winners.length < count && pool.length) {
    const total = pool.reduce((s, e) => s + e.entries, 0);
    let r = rng(total);
    let idx = 0;
    for (; idx < pool.length; idx++) { r -= pool[idx]!.entries; if (r < 0) break; }
    const [w] = pool.splice(Math.min(idx, pool.length - 1), 1);
    winners.push(w!.userId);
  }
  return winners;
}

// ---------- Discord-Limits ----------
export interface EmbedLike {
  title?: string | null; description?: string | null; url?: string | null;
  footer?: { text: string } | null; author?: { name: string } | null;
  fields?: { name: string; value: string; inline?: boolean }[];
}

export function validateEmbed(e: EmbedLike): string[] {
  const errs: string[] = [];
  const len = (s?: string | null) => s?.length ?? 0;
  if (len(e.title) > 256) errs.push("Titel > 256 Zeichen");
  if (len(e.description) > 4096) errs.push("Beschreibung > 4096 Zeichen");
  if ((e.fields?.length ?? 0) > 25) errs.push("Mehr als 25 Felder");
  e.fields?.forEach((f, i) => {
    if (!f.name || f.name.length > 256) errs.push(`Feld ${i + 1}: Name 1-256 Zeichen`);
    if (!f.value || f.value.length > 1024) errs.push(`Feld ${i + 1}: Wert 1-1024 Zeichen`);
  });
  if (len(e.footer?.text) > 2048) errs.push("Footer > 2048 Zeichen");
  if (len(e.author?.name) > 256) errs.push("Autor > 256 Zeichen");
  const total = len(e.title) + len(e.description) + len(e.footer?.text) + len(e.author?.name) +
    (e.fields ?? []).reduce((s, f) => s + f.name.length + f.value.length, 0);
  if (total > 6000) errs.push("Embed gesamt > 6000 Zeichen");
  if (!e.title && !e.description && !(e.fields?.length)) errs.push("Embed ist leer");
  return errs;
}

export const isSnowflake = (s: unknown): s is string => typeof s === "string" && /^\d{17,20}$/.test(s);

export const CUSTOM_COMMAND_NAME = /^[a-z0-9_-]{1,32}$/;
