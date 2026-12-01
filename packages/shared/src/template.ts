export type TemplateVars = Partial<Record<
  | "user" | "username" | "displayname" | "avatar" | "server" | "membercount"
  | "accountage" | "joindate" | "boostcount" | "servericon" | "level" | "xp"
  | "channel" | "ticket" | "reason" | "moderator" | "case" | "prize" | "winners",
  string | number
>>;

export const TEMPLATE_VARIABLES = [
  "user", "username", "displayname", "avatar", "server", "membercount",
  "accountage", "joindate", "boostcount", "servericon",
] as const;

/** Ersetzt {var}. Unbekannte Variablen bleiben stehen. Kein Code-Eval. */
export function renderTemplate(tpl: string, vars: TemplateVars): string {
  return tpl.replace(/\{([a-z]+)\}/g, (full, key: string) => {
    const v = (vars as Record<string, string | number | undefined>)[key];
    return v === undefined ? full : String(v);
  });
}

/** Verhindert @everyone/@here durch Nutzereingaben. */
export function neutralizeMassMentions(s: string): string {
  return s.replace(/@(everyone|here)/g, "@​$1");
}
