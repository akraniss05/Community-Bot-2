import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Key aus ENV: 32 Byte als base64 oder hex. */
export function parseKey(raw: string | undefined): Buffer {
  if (!raw) throw new Error("ENCRYPTION_KEY fehlt");
  const b = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (b.length !== 32) throw new Error("ENCRYPTION_KEY muss 32 Byte lang sein (base64 oder hex)");
  return b;
}

/** AES-256-GCM. Format: v1.iv.tag.data (base64url). */
export function encrypt(plain: string, key: Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

export function decrypt(payload: string, key: Buffer): string {
  const [v, iv, tag, data] = payload.split(".");
  if (v !== "v1" || !iv || !tag || data === undefined) throw new Error("Ungültiges Chiffrat");
  const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}

export function encryptBuffer(buf: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([Buffer.from("LLB1"), iv, c.getAuthTag(), data]);
}

export function decryptBuffer(buf: Buffer, key: Buffer): Buffer {
  if (buf.subarray(0, 4).toString() !== "LLB1") throw new Error("Ungültiges Backup-Format");
  const iv = buf.subarray(4, 16), tag = buf.subarray(16, 32), data = buf.subarray(32);
  const d = createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]);
}

/** CSRF-Token an Session gebunden (HMAC). */
export const csrfFor = (sessionId: string, secret: string) => createHmac("sha256", secret).update("csrf:" + sessionId).digest("base64url");
export const verifyCsrf = (sessionId: string, token: string | undefined, secret: string) => !!token && safeEqual(csrfFor(sessionId, secret), token);

export function signValue(value: string, secret: string) {
  return `${value}.${createHmac("sha256", secret).update(value).digest("base64url")}`;
}
export function unsignValue(signed: string, secret: string): string | null {
  const i = signed.lastIndexOf(".");
  if (i < 1) return null;
  const v = signed.slice(0, i);
  return safeEqual(signValue(v, secret), signed) ? v : null;
}

// ---------- SSRF ----------
export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const l = ip.toLowerCase();
  if (l.startsWith("::ffff:")) return isPrivateIp(l.slice(7));
  return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80");
}

/** Prüft externe Bild-/Integrations-URL: nur https, kein privates Netz. */
export async function assertSafeUrl(raw: string, resolve = true): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("Ungültige URL"); }
  if (u.protocol !== "https:") throw new Error("Nur https-URLs erlaubt");
  if (u.username || u.password) throw new Error("Zugangsdaten in URL nicht erlaubt");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Interne Hosts nicht erlaubt");
  if (isIP(host)) { if (isPrivateIp(host)) throw new Error("Private IP nicht erlaubt"); return u; }
  if (resolve) {
    const addrs = await lookup(host, { all: true }).catch(() => { throw new Error("Host nicht auflösbar"); });
    if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("Host zeigt auf privates Netz");
  }
  return u;
}

/** Statische Prüfung ohne DNS (z. B. im Bot vor Embed-Bild). */
export function isSafeHttpsUrlSync(raw: string): boolean {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^\[|\]$/g, "");
    if (u.protocol !== "https:" || u.username || host === "localhost") return false;
    return !(isIP(host) && isPrivateIp(host));
  } catch { return false; }
}
