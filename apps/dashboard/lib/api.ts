"use client";

let csrf: string | null = null;
export const setCsrf = (t: string | null) => { csrf = t; };

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public body: Record<string, unknown>) { super(message); }
}

/** Fetch-Wrapper: Cookies, CSRF-Header, einheitliche Fehler. */
export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set("Content-Type", "application/json");
  if (init.method && init.method !== "GET" && csrf) headers.set("x-csrf-token", csrf);
  const res = await fetch(`/api${path}`, { ...init, headers, credentials: "same-origin", signal: init.signal ?? AbortSignal.timeout(25000), body: init.json !== undefined ? JSON.stringify(init.json) : init.body });
  const ct = res.headers.get("content-type") ?? "";
  const body = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok) {
    const b = (body !== null && typeof body === "object" ? body : { message: body }) as Record<string, unknown>;
    const issues = Array.isArray(b.issues) ? (b.issues as { path: string; message: string }[]).map((i) => `${i.path}: ${i.message}`).join("; ") : "";
    throw new ApiError(res.status, String(b.error ?? "error"), issues || String(b.message ?? `Fehler ${res.status}`), b);
  }
  return body as T;
}

export interface Me { id: string; discordId: string; username: string; avatar: string | null; status: string; globalRole: string; locale: "de" | "en"; statusReason: string | null }
