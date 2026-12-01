import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  API_PORT: z.coerce.number().default(4000),
  API_HOST: z.string().default("0.0.0.0"),
  PUBLIC_URL: z.string().url().default("http://localhost:3000"),
  FRONTEND_URL: z.string().url().refine((s) => new URL(s).origin === s, "FRONTEND_URL muss ein Origin ohne Pfad sein").optional(),
  DISCORD_CLIENT_ID: z.string().min(1),
  DISCORD_CLIENT_SECRET: z.string().min(1),
  DISCORD_BOT_TOKEN: z.string().min(1),
  OWNER_DISCORD_IDS: z.string().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean)),
  SUPPORT_GUILD_ID: z.string().regex(/^\d{17,20}$/).optional(),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET muss >= 32 Zeichen haben"),
  ENCRYPTION_KEY: z.string().min(32),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().optional(),
  BACKUP_DIR: z.string().default("./backups"),
  SESSION_DAYS: z.coerce.number().default(7),
  TRUST_PROXY: z.string().default("true").transform((s) => s === "true"),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(src: Record<string, string | undefined> = process.env): Env {
  const r = schema.safeParse(src);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Ungültige Konfiguration:\n${msg}`);
  }
  return r.data;
}

export const redirectUri = (env: Env) => `${env.PUBLIC_URL}/api/auth/callback`;
