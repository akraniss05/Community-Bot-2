const UNITS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 };

/** "10m", "1h30m", "2d" -> Sekunden. null bei ungültig. */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase();
  if (!s) return null;
  if (!/^(\d+\s*[smhdw]\s*)+$/.test(s)) return null;
  let total = 0;
  for (const m of s.matchAll(/(\d+)\s*([smhdw])/g)) total += Number(m[1]) * (UNITS[m[2]!] ?? 0);
  return total > 0 && Number.isSafeInteger(total) ? total : null;
}

export function formatDuration(seconds: number, locale: "de" | "en" = "de"): string {
  const parts: string[] = [];
  const names =
    locale === "de"
      ? { d: "T", h: "Std", m: "Min", s: "Sek" }
      : { d: "d", h: "h", m: "m", s: "s" };
  let rest = Math.max(0, Math.floor(seconds));
  const d = Math.floor(rest / 86400); rest %= 86400;
  const h = Math.floor(rest / 3600); rest %= 3600;
  const m = Math.floor(rest / 60); const s = rest % 60;
  if (d) parts.push(`${d} ${names.d}`);
  if (h) parts.push(`${h} ${names.h}`);
  if (m) parts.push(`${m} ${names.m}`);
  if (s || parts.length === 0) parts.push(`${s} ${names.s}`);
  return parts.join(" ");
}
