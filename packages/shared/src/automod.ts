import type { ModuleConfig } from "./modules";

export interface AutoModMessage {
  guildId: string;
  channelId: string;
  authorId: string;
  roleIds: string[];
  content: string;
  mentionCount: number;
  mentionsEveryone: boolean;
  attachmentNames: string[];
  isWebhook: boolean;
  timestamp: number;
}

export interface AutoModRule {
  name: string;
  enabled: boolean;
  priority: number;
  type: string;
  threshold: number;
  windowSeconds: number;
  words: string[];
  actions: string[];
  timeoutMinutes: number;
  exemptRoles: string[];
  exemptChannels: string[];
  message: string;
  logChannel: string | null;
}

export interface AutoModHit {
  rule: AutoModRule;
  reason: string;
}

const INVITE_RE = /(?:discord(?:app)?\.com\/invite|discord\.gg|dsc\.gg)\/[\w-]+/i;
const URL_RE = /https?:\/\/([^\s/<>"']+)/gi;
const EMOJI_RE = /<a?:\w+:\d+>|\p{Extended_Pictographic}/gu;
const ZALGO_RE = /[̀-ͯ҉᪰-᫿᷀-᷿⃐-⃿︠-︯]/g;

/** Bekannte Phishing-Muster. Ergänzbar über Regel-Wortliste. */
const PHISHING_PATTERNS: RegExp[] = [
  /d[i1l]s[c(]o?[o0]?r[cd]-?(?:nitro|gift|app)\b/i,
  /\bdlscord|disc0rd|discorcl|dicsord|discrod|discordd\b/i,
  /steam(?:c|k)omm?un(?:i|l|1)ty(?!\.com\b)/i,
  /steamcommunlty|stearncommunity|steamcornmunity/i,
  /free\s*(?:discord\s*)?nitro/i,
  /nitro\s*(?:for\s*)?free/i,
  /@everyone.*(?:gift|nitro|airdrop|giveaway).*https?:\/\//i,
  /(?:airdrop|claim).{0,30}(?:nft|crypto|wallet)/i,
];

const OFFICIAL = new Set(["discord.com", "discord.gg", "discordapp.com", "discord.media", "steamcommunity.com", "steampowered.com"]);

export function extractDomains(content: string): string[] {
  const out: string[] = [];
  for (const m of content.matchAll(URL_RE)) {
    const host = m[1]!.toLowerCase().split(":")[0]!.replace(/^www\./, "");
    out.push(host);
  }
  return out;
}

const domainAllowed = (host: string, allow: string[]) =>
  allow.some((a) => {
    const d = a.toLowerCase().replace(/^\*?\.?/, "").replace(/^www\./, "");
    return host === d || host.endsWith("." + d);
  });

export function isPhishing(content: string, extra: string[] = []): boolean {
  if (PHISHING_PATTERNS.some((r) => r.test(content))) return true;
  const domains = extractDomains(content);
  for (const d of domains) {
    if (OFFICIAL.has(d)) continue;
    if (extra.some((e) => d === e.toLowerCase() || d.endsWith("." + e.toLowerCase()))) return true;
    // Lookalike: enthält "discord"/"steam" ohne offizielle Domain
    if (/d[i1]sc[o0]rd|steamc[o0]m/.test(d) && !OFFICIAL.has(d)) return true;
  }
  return false;
}

const normalize = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/@/g, "a").replace(/\$/g, "s");

export function containsBlockedWord(content: string, words: string[]): string | null {
  const n = normalize(content);
  const tokens = new Set(n.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  for (const raw of words) {
    const w = normalize(raw.trim());
    if (!w) continue;
    if (w.includes(" ")) { if (n.includes(w)) return raw; continue; }
    if (w.endsWith("*")) { const p = w.slice(0, -1); for (const t of tokens) if (t.startsWith(p)) return raw; continue; }
    if (tokens.has(w)) return raw;
  }
  return null;
}

interface Entry { t: number; c: string }

/**
 * Zustandsbehafteter AutoMod. Merkt sich pro Nutzer kurze Historie (max 50 Einträge, max 1h).
 */
export class AutoModEngine {
  private history = new Map<string, Entry[]>();

  private push(key: string, e: Entry) {
    const arr = this.history.get(key) ?? [];
    arr.push(e);
    while (arr.length > 50) arr.shift();
    this.history.set(key, arr);
    return arr;
  }

  /** Alte Einträge entfernen (Memory-Leak-Schutz). */
  cleanup(now = Date.now(), maxAgeMs = 3_600_000) {
    for (const [k, arr] of this.history) {
      const kept = arr.filter((e) => now - e.t < maxAgeMs);
      if (kept.length) this.history.set(k, kept); else this.history.delete(k);
    }
  }

  get size() { return this.history.size; }

  check(cfg: ModuleConfig, msg: AutoModMessage): AutoModHit[] {
    if (cfg.exemptChannels?.includes(msg.channelId)) return [];
    if (msg.roleIds.some((r) => cfg.exemptRoles?.includes(r))) return [];
    const key = `${msg.guildId}:${msg.authorId}`;
    const hist = this.push(key, { t: msg.timestamp, c: msg.content });
    const rules = [...((cfg.rules ?? []) as AutoModRule[])]
      .filter((r) => r.enabled)
      .sort((a, b) => b.priority - a.priority);
    const hits: AutoModHit[] = [];
    for (const rule of rules) {
      if (rule.exemptChannels.includes(msg.channelId)) continue;
      if (msg.roleIds.some((r) => rule.exemptRoles.includes(r))) continue;
      const reason = evaluateRule(rule, msg, hist);
      if (reason) hits.push({ rule, reason });
    }
    return hits;
  }
}

export function evaluateRule(rule: AutoModRule, msg: AutoModMessage, hist: Entry[]): string | null {
  const windowMs = rule.windowSeconds * 1000;
  const recent = hist.filter((e) => msg.timestamp - e.t <= windowMs);
  const c = msg.content;
  switch (rule.type) {
    case "spam":
      return recent.length >= rule.threshold ? `${recent.length} Nachrichten in ${rule.windowSeconds}s` : null;
    case "duplicates": {
      const norm = c.trim().toLowerCase();
      if (!norm) return null;
      const same = recent.filter((e) => e.c.trim().toLowerCase() === norm).length;
      return same >= rule.threshold ? `${same}x gleiche Nachricht` : null;
    }
    case "mentions":
      return msg.mentionCount >= rule.threshold ? `${msg.mentionCount} Erwähnungen` : null;
    case "massmention":
      return msg.mentionsEveryone ? "@everyone/@here" : null;
    case "emoji": {
      const n = c.match(EMOJI_RE)?.length ?? 0;
      return n >= rule.threshold ? `${n} Emojis` : null;
    }
    case "caps": {
      const letters = c.replace(/[^\p{L}]/gu, "");
      if (letters.length < 8) return null;
      const upper = letters.replace(/[^\p{Lu}]/gu, "").length;
      const pct = Math.round((upper / letters.length) * 100);
      return pct >= rule.threshold ? `${pct}% Großbuchstaben` : null;
    }
    case "words": {
      const w = containsBlockedWord(c, rule.words);
      return w ? `Verbotenes Wort: ${w}` : null;
    }
    case "invites":
      return INVITE_RE.test(c) ? "Discord-Einladung" : null;
    case "links": {
      const bad = extractDomains(c).filter((d) => !domainAllowed(d, rule.words));
      return bad.length ? `Link: ${bad[0]}` : null;
    }
    case "phishing":
      return isPhishing(c, rule.words) ? "Phishing/Scam-Verdacht" : null;
    case "attachments": {
      const exts = rule.words.map((w) => w.toLowerCase().replace(/^\./, ""));
      const hit = msg.attachmentNames.find((n) => exts.includes(n.toLowerCase().split(".").pop() ?? ""));
      return hit ? `Dateityp: ${hit}` : null;
    }
    case "length":
      return c.length >= rule.threshold ? `${c.length} Zeichen` : null;
    case "zalgo": {
      const n = c.match(ZALGO_RE)?.length ?? 0;
      return n >= rule.threshold ? `${n} kombinierende Zeichen` : null;
    }
    case "webhook":
      return msg.isWebhook && (INVITE_RE.test(c) || isPhishing(c) || msg.mentionsEveryone) ? "Verdächtige Webhook-Nachricht" : null;
    default:
      return null;
  }
}
