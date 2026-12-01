/** Globale Dashboard-Rollen (getrennt von Discord-Serverrollen). */
export const GLOBAL_ROLES = ["OWNER", "SUPER_ADMIN", "ADMIN", "SUPPORT", "USER"] as const;
export type GlobalRole = (typeof GLOBAL_ROLES)[number];
export const USER_STATUSES = ["PENDING", "APPROVED", "REJECTED", "SUSPENDED", "BANNED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

const GLOBAL_RANK: Record<GlobalRole, number> = { OWNER: 100, SUPER_ADMIN: 80, ADMIN: 60, SUPPORT: 40, USER: 10 };
export const globalRank = (r: GlobalRole) => GLOBAL_RANK[r];

/** Darf actor die globale Rolle target vergeben/ändern? Schutz vor Privilegieneskalation. */
export function canAssignGlobalRole(actor: GlobalRole, currentTarget: GlobalRole, newRole: GlobalRole): boolean {
  if (newRole === "OWNER") return false; // Owner nur über ENV
  if (currentTarget === "OWNER") return false;
  const a = GLOBAL_RANK[actor];
  return a > GLOBAL_RANK[currentTarget] && a > GLOBAL_RANK[newRole];
}

/** Serverbezogene Zugriffsebenen. */
export const GUILD_LEVELS = ["NONE", "ANALYTICS", "MODERATOR", "MANAGER", "ADMIN", "OWNER"] as const;
export type GuildLevel = (typeof GUILD_LEVELS)[number];
export const guildLevelRank = (l: GuildLevel) => GUILD_LEVELS.indexOf(l);
export const atLeast = (have: GuildLevel, need: GuildLevel) => guildLevelRank(have) >= guildLevelRank(need);

export const PERM = {
  ADMINISTRATOR: 1n << 3n,
  MANAGE_GUILD: 1n << 5n,
} as const;

export function resolveGuildLevel(input: {
  isOwner: boolean;
  permissions: string | bigint;
  memberRoleIds?: string[];
  general?: { dashboardManagers?: string[]; dashboardModerators?: string[]; analyticsViewers?: string[] };
}): GuildLevel {
  if (input.isOwner) return "OWNER";
  const p = typeof input.permissions === "bigint" ? input.permissions : BigInt(input.permissions || "0");
  if ((p & PERM.ADMINISTRATOR) === PERM.ADMINISTRATOR) return "ADMIN";
  if ((p & PERM.MANAGE_GUILD) === PERM.MANAGE_GUILD) return "MANAGER";
  const r = input.memberRoleIds ?? [];
  const g = input.general ?? {};
  if (r.some((x) => g.dashboardManagers?.includes(x))) return "MANAGER";
  if (r.some((x) => g.dashboardModerators?.includes(x))) return "MODERATOR";
  if (r.some((x) => g.analyticsViewers?.includes(x))) return "ANALYTICS";
  return "NONE";
}
