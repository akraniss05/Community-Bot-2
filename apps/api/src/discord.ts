const API = "https://discord.com/api/v10";

export interface TokenSet { access_token: string; refresh_token: string; expires_in: number; scope: string }
export interface DiscordUser { id: string; username: string; global_name?: string | null; avatar?: string | null }
export interface PartialGuild { id: string; name: string; icon: string | null; owner: boolean; permissions: string }
export interface Channel { id: string; name: string; type: number; parent_id?: string | null; position: number }
export interface Role { id: string; name: string; color: number; position: number; managed: boolean; permissions: string }
export interface Member { user?: DiscordUser; roles: string[]; nick?: string | null; joined_at?: string }

export interface DiscordApi {
  exchangeCode(code: string, redirectUri: string): Promise<TokenSet>;
  refresh(refreshToken: string): Promise<TokenSet>;
  getUser(accessToken: string): Promise<DiscordUser>;
  getUserGuilds(accessToken: string): Promise<PartialGuild[]>;
  getChannels(guildId: string): Promise<Channel[]>;
  getRoles(guildId: string): Promise<Role[]>;
  getMember(guildId: string, userId: string): Promise<Member | null>;
  searchMembers(guildId: string, query: string, limit?: number): Promise<Member[]>;
}

export class DiscordHttpError extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

/** Fetch mit Rate-Limit-Handling (Retry-After) und begrenzten Wiederholungen. */
async function call<T>(path: string, init: RequestInit, attempt = 0): Promise<T> {
  const res = await fetch(API + path, { ...init, signal: AbortSignal.timeout(10_000) });
  if (res.status === 429 && attempt < 3) {
    const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
    const wait = Math.min(10_000, Math.ceil((body.retry_after ?? 1) * 1000));
    await new Promise((r) => setTimeout(r, wait));
    return call<T>(path, init, attempt + 1);
  }
  if (res.status >= 500 && attempt < 2) {
    await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    return call<T>(path, init, attempt + 1);
  }
  if (!res.ok) throw new DiscordHttpError(res.status, `Discord API ${res.status} ${path.split("?")[0]}`);
  return (await res.json()) as T;
}

export function createDiscordApi(cfg: { clientId: string; clientSecret: string; botToken: string }): DiscordApi {
  const bot = { Authorization: `Bot ${cfg.botToken}` };
  const form = (o: Record<string, string>) => ({
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...o }),
  });
  return {
    exchangeCode: (code, redirectUri) => call("/oauth2/token", form({ grant_type: "authorization_code", code, redirect_uri: redirectUri })),
    refresh: (rt) => call("/oauth2/token", form({ grant_type: "refresh_token", refresh_token: rt })),
    getUser: (at) => call("/users/@me", { headers: { Authorization: `Bearer ${at}` } }),
    getUserGuilds: (at) => call("/users/@me/guilds", { headers: { Authorization: `Bearer ${at}` } }),
    getChannels: (g) => call(`/guilds/${g}/channels`, { headers: bot }),
    getRoles: (g) => call(`/guilds/${g}/roles`, { headers: bot }),
    getMember: async (g, u) => {
      try { return await call<Member>(`/guilds/${g}/members/${u}`, { headers: bot }); }
      catch (e) { if (e instanceof DiscordHttpError && e.status === 404) return null; throw e; }
    },
    searchMembers: (g, q, limit = 25) => call(`/guilds/${g}/members/search?query=${encodeURIComponent(q)}&limit=${limit}`, { headers: bot }),
  };
}

export const avatarUrl = (u: { id: string; avatar?: string | null }) =>
  u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(u.id) >> 22n) % 6}.png`;
export const guildIconUrl = (g: { id: string; icon?: string | null }) =>
  g.icon ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128` : null;
