import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DISCORD_BOT_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().optional(),
  PUBLIC_URL: z.string().url().default("http://localhost:3000"),
  /** Nur für Entwicklung: Befehle sofort auf einem Testserver registrieren. */
  DEV_GUILD_ID: z.string().optional(),
  BOT_HEALTH_PORT: z.coerce.number().default(4001),
  SHARD_COUNT: z.string().default("auto"),
});

export type BotEnv = z.infer<typeof schema>;
export function loadBotEnv(src = process.env): BotEnv {
  const r = schema.safeParse(src);
  if (!r.success) throw new Error("Ungültige Bot-Konfiguration:\n" + r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"));
  return r.data;
}
