import type { User } from "@liverylab/database";
import { decrypt, encrypt } from "@liverylab/security";
import { resolveGuildLevel, safeModuleConfig, type GuildLevel } from "@liverylab/shared";
import type { Deps } from "./app";
import { DiscordHttpError, type PartialGuild } from "./discord";

const TTL = 60_000;

/** Ermittelt Serverberechtigungen serverseitig aus Discord-Daten (gecached). */
export class GuildAccess {
  private guildCache = new Map<string, { at: number; guilds: PartialGuild[] }>();
  private memberCache = new Map<string, { at: number; roles: string[] | null }>();

  constructor(private deps: Deps, private key: Buffer) {}

  invalidate(userId: string) { this.guildCache.delete(userId); }

  async accessToken(user: User): Promise<string> {
    if (!user.accessTokenEnc) throw new DiscordHttpError(401, "Kein Discord-Token");
    if (user.tokenExpiresAt && user.tokenExpiresAt.getTime() - Date.now() < 60_000 && user.refreshTokenEnc) {
      const t = await this.deps.discord.refresh(decrypt(user.refreshTokenEnc, this.key));
      await this.deps.db.user.update({
        where: { id: user.id },
        data: { accessTokenEnc: encrypt(t.access_token, this.key), refreshTokenEnc: encrypt(t.refresh_token, this.key), tokenExpiresAt: new Date(Date.now() + t.expires_in * 1000) },
      });
      return t.access_token;
    }
    return decrypt(user.accessTokenEnc, this.key);
  }

  async userGuilds(user: User): Promise<PartialGuild[]> {
    const c = this.guildCache.get(user.id);
    if (c && Date.now() - c.at < TTL) return c.guilds;
    const guilds = await this.deps.discord.getUserGuilds(await this.accessToken(user));
    this.guildCache.set(user.id, { at: Date.now(), guilds });
    if (this.guildCache.size > 5000) this.guildCache.delete(this.guildCache.keys().next().value!);
    return guilds;
  }

  private async memberRoles(guildId: string, discordId: string): Promise<string[] | null> {
    const k = `${guildId}:${discordId}`;
    const c = this.memberCache.get(k);
    if (c && Date.now() - c.at < TTL) return c.roles;
    const m = await this.deps.discord.getMember(guildId, discordId).catch(() => null);
    const roles = m?.roles ?? null;
    this.memberCache.set(k, { at: Date.now(), roles });
    if (this.memberCache.size > 20000) this.memberCache.delete(this.memberCache.keys().next().value!);
    return roles;
  }

  async level(user: User, guildId: string): Promise<GuildLevel> {
    const guilds = await this.userGuilds(user);
    const g = guilds.find((x) => x.id === guildId);
    if (!g) return "NONE";
    const base = resolveGuildLevel({ isOwner: g.owner, permissions: g.permissions });
    if (base !== "NONE") return base;
    const gen = await this.deps.db.moduleConfig.findUnique({ where: { guildId_module: { guildId, module: "general" } } });
    const general = safeModuleConfig("general", gen?.config ?? {});
    const any = [...general.dashboardManagers, ...general.dashboardModerators, ...general.analyticsViewers].length > 0;
    if (!any) return "NONE";
    const roles = await this.memberRoles(guildId, user.discordId);
    return resolveGuildLevel({ isOwner: false, permissions: "0", memberRoleIds: roles ?? [], general });
  }
}
