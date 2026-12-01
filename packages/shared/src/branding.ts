/** Permanentes Branding. Server-Admins können es nicht entfernen. */
export const BRAND_NAME = "LiveryLab Community Bot";
export const BRAND_FOOTER = BRAND_NAME;

export const COLORS = {
  bg: "#09090F",
  bgSecondary: "#11111B",
  card: "#181824",
  purple: "#8B5CF6",
  purpleDark: "#6D28D9",
  pink: "#EC4899",
  magenta: "#D946EF",
  text: "#F8FAFC",
  textMuted: "#94A3B8",
  success: "#22C55E",
  warning: "#F59E0B",
  error: "#EF4444",
} as const;

export const hexToInt = (hex: string): number => parseInt(hex.replace("#", ""), 16);

export const EMBED_COLORS = {
  default: hexToInt(COLORS.purple),
  accent: hexToInt(COLORS.pink),
  success: hexToInt(COLORS.success),
  warning: hexToInt(COLORS.warning),
  error: hexToInt(COLORS.error),
} as const;

/**
 * Footer immer mit Branding. Eigener Footer-Text wird vorangestellt,
 * das Branding bleibt am Ende erhalten.
 */
export function brandedFooter(custom?: string | null): string {
  const c = (custom ?? "").replaceAll(BRAND_NAME, "").replace(/[\s•|-]+$/g, "").trim();
  const text = c ? `${c} • ${BRAND_FOOTER}` : BRAND_FOOTER;
  return text.slice(0, 2048);
}

/** Dezentes Branding für normale Textnachrichten. */
export function brandedText(content: string): string {
  const suffix = `\n-# ${BRAND_NAME}`;
  if (content.includes(BRAND_NAME)) return content.slice(0, 2000);
  return content.slice(0, 2000 - suffix.length) + suffix;
}
