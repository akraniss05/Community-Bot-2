import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { DB } from "@liverylab/database";
import { Prisma } from "@liverylab/database";
import { decryptBuffer, encryptBuffer } from "@liverylab/security";
import { MODULE_MAP, validateModuleConfig } from "@liverylab/shared";

/**
 * Konfigurations-Backups (verschlüsselt, AES-256-GCM, SHA-256-Prüfsumme).
 * Enthält: Moduleinstellungen aller/eines Servers. Discord-Inhalte (Nachrichten,
 * Kanäle, Rollen) sind NICHT enthalten und können technisch nicht wiederhergestellt werden.
 */
interface BackupData {
  format: "liverylab-backup";
  version: 1;
  createdAt: string;
  guilds: Record<string, { name: string; modules: Record<string, { enabled: boolean; config: unknown; version: number }> }>;
}

export async function createBackup(db: DB, key: Buffer, dir: string, actor: string, guildId?: string) {
  const guilds = await db.guild.findMany({ where: guildId ? { id: guildId } : {}, include: { modules: true } });
  const data: BackupData = { format: "liverylab-backup", version: 1, createdAt: new Date().toISOString(), guilds: {} };
  for (const g of guilds) {
    data.guilds[g.id] = { name: g.name, modules: Object.fromEntries(g.modules.map((m) => [m.module, { enabled: m.enabled, config: m.config, version: m.version }])) };
  }
  const plain = Buffer.from(JSON.stringify(data));
  const enc = encryptBuffer(plain, key);
  const checksum = createHash("sha256").update(enc).digest("hex");
  const fileName = `backup-${guildId ?? "all"}-${Date.now()}.enc`;
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, fileName), enc, { mode: 0o600 });
  return db.backupRecord.create({ data: { guildId: guildId ?? null, kind: guildId ? "guild-config" : "full-config", fileName, sizeBytes: enc.length, checksum, createdBy: actor } });
}

export const listBackups = (db: DB) => db.backupRecord.findMany({ orderBy: { createdAt: "desc" }, take: 100 });

export async function readBackup(db: DB, key: Buffer, dir: string, id: string) {
  const record = await db.backupRecord.findUnique({ where: { id } });
  if (!record) throw Object.assign(new Error("Backup nicht gefunden"), { statusCode: 404 });
  const file = path.join(dir, path.basename(record.fileName));
  const enc = await readFile(file);
  if (createHash("sha256").update(enc).digest("hex") !== record.checksum) throw Object.assign(new Error("Prüfsumme stimmt nicht – Backup beschädigt"), { statusCode: 422 });
  const data = JSON.parse(decryptBuffer(enc, key).toString()) as BackupData;
  if (data.format !== "liverylab-backup") throw Object.assign(new Error("Unbekanntes Format"), { statusCode: 422 });
  return { record, data };
}

export async function restoreBackup(db: DB, key: Buffer, dir: string, id: string, guildId: string, module: string | undefined, dryRun: boolean, actor: string) {
  const { data } = await readBackup(db, key, dir, id);
  const g = data.guilds[guildId];
  if (!g) throw Object.assign(new Error("Server nicht im Backup"), { statusCode: 404 });
  const changes: { module: string; enabled: boolean }[] = [];
  for (const [mid, m] of Object.entries(g.modules)) {
    if (module && mid !== module) continue;
    if (!MODULE_MAP.has(mid)) continue;
    const cfg = validateModuleConfig(mid, m.config);
    changes.push({ module: mid, enabled: m.enabled });
    if (dryRun) continue;
    await db.$transaction(async (tx) => {
      const cur = await tx.moduleConfig.findUnique({ where: { guildId_module: { guildId, module: mid } } });
      const version = (cur?.version ?? 0) + 1;
      await tx.moduleConfig.upsert({
        where: { guildId_module: { guildId, module: mid } },
        create: { guildId, module: mid, enabled: m.enabled, config: cfg as Prisma.InputJsonValue, version, updatedBy: actor },
        update: { enabled: m.enabled, config: cfg as Prisma.InputJsonValue, version, updatedBy: actor },
      });
      await tx.configHistory.create({ data: { guildId, module: mid, version, enabled: m.enabled, config: cfg as Prisma.InputJsonValue, changedBy: actor } });
    });
  }
  return { dryRun, changes };
}
