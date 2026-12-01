import { describe, expect, it } from "vitest";
import { assertSafeUrl, csrfFor, decrypt, decryptBuffer, encrypt, encryptBuffer, isPrivateIp, isSafeHttpsUrlSync, parseKey, signValue, unsignValue, verifyCsrf } from "../src";

const key = parseKey(Buffer.alloc(32, 7).toString("base64"));

describe("security", () => {
  it("AES-GCM roundtrip + Manipulationsschutz", () => {
    const c = encrypt("geheim", key);
    expect(c).not.toContain("geheim");
    expect(decrypt(c, key)).toBe("geheim");
    const parts = c.split(".");
    parts[3] = Buffer.from("xxxx").toString("base64url");
    expect(() => decrypt(parts.join("."), key)).toThrow();
    expect(decryptBuffer(encryptBuffer(Buffer.from("abc"), key), key).toString()).toBe("abc");
  });
  it("Key-Validierung", () => {
    expect(() => parseKey("kurz")).toThrow();
    expect(() => parseKey(undefined)).toThrow();
  });
  it("CSRF gebunden an Session", () => {
    const tok = csrfFor("s1", "secret");
    expect(verifyCsrf("s1", tok, "secret")).toBe(true);
    expect(verifyCsrf("s2", tok, "secret")).toBe(false);
    expect(verifyCsrf("s1", undefined, "secret")).toBe(false);
  });
  it("signierte Werte", () => {
    const s = signValue("abc", "k");
    expect(unsignValue(s, "k")).toBe("abc");
    expect(unsignValue(s + "x", "k")).toBeNull();
    expect(unsignValue(s, "other")).toBeNull();
  });
  it("SSRF-Schutz", async () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.1.2.3")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("::ffff:192.168.0.1")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
    await expect(assertSafeUrl("http://example.com", false)).rejects.toThrow();
    await expect(assertSafeUrl("https://127.0.0.1/x", false)).rejects.toThrow();
    await expect(assertSafeUrl("https://localhost/x", false)).rejects.toThrow();
    await expect(assertSafeUrl("https://user:pw@example.com", false)).rejects.toThrow();
    await expect(assertSafeUrl("https://cdn.example.com/a.png", false)).resolves.toBeInstanceOf(URL);
    expect(isSafeHttpsUrlSync("https://10.0.0.1/a")).toBe(false);
    expect(isSafeHttpsUrlSync("https://i.imgur.com/a.png")).toBe(true);
  });
});
