"use client";
import { useState } from "react";
import { MODULE_MAP } from "@liverylab/shared";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { PageHead } from "@/components/data";
import { Button, ConfirmDialog, Panel, useToast } from "@/components/ui";

interface Change { module: string; enabledBefore: boolean; enabledAfter: boolean; changedFields: string[] }
export default function Backup() {
  const { info, reload } = useGuild();
  const toast = useToast();
  const [pending, setPending] = useState<{ modules: unknown; changes: Change[] } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const upload = async (f: File) => {
    try {
      const j = JSON.parse(await f.text());
      if (j.format !== "liverylab-config") throw new Error("Keine LiveryLab-Konfigurationsdatei.");
      const r = await api<{ changes: Change[] }>(`/guilds/${info.guild.id}/import`, { method: "POST", json: { modules: j.modules, dryRun: true } });
      setPending({ modules: j.modules, changes: r.changes });
    } catch (e) { toast("err", (e as Error).message); }
  };
  const apply = async () => {
    try { const r = await api<{ applied: number }>(`/guilds/${info.guild.id}/import`, { method: "POST", json: { modules: pending!.modules, dryRun: false, confirm: "IMPORT" } }); toast("ok", `${r.applied} Module importiert.`); setPending(null); await reload(); }
    catch (e) { toast("err", (e as Error).message); }
  };
  return (
    <>
      <PageHead title="Import & Export" text="Sichere die Bot-Einstellungen dieses Servers als Datei oder übernimm sie von einem anderen Server." />
      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="Exportieren"><p className="text-sm text-muted">Lädt alle Moduleinstellungen als JSON herunter.</p><a href={`/api/guilds/${info.guild.id}/export`} className="mt-4 inline-flex h-10 items-center rounded-[var(--radius-ctl)] bg-gradient-to-r from-purple to-pink px-4 font-semibold text-white">Konfiguration herunterladen</a></Panel>
        <Panel title="Importieren"><p className="text-sm text-muted">Du siehst vor dem Übernehmen eine Vorschau. Jede Änderung landet in der Versionshistorie.</p>
          <label className="mt-4 inline-flex h-10 cursor-pointer items-center rounded-[var(--radius-ctl)] border border-line px-4 font-semibold hover:border-purple/60">Datei wählen<input type="file" accept="application/json" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
          {pending && <div className="mt-5"><p className="text-sm font-semibold">{pending.changes.length} Module würden sich ändern:</p><ul className="mt-2 space-y-1 text-sm text-muted">{pending.changes.map((c) => <li key={c.module}>{MODULE_MAP.get(c.module)?.name.de}: {c.changedFields.length} Felder{c.enabledBefore !== c.enabledAfter ? `, ${c.enabledAfter ? "aktiviert" : "deaktiviert"}` : ""}</li>)}</ul>
            <div className="mt-4 flex gap-2"><Button variant="ghost" onClick={() => setPending(null)}>Verwerfen</Button><Button disabled={!pending.changes.length} onClick={() => setConfirm(true)}>Konfiguration importieren</Button></div></div>}
        </Panel>
      </div>
      <Panel title="Was gesichert wird" className="mt-6"><p className="text-sm leading-relaxed text-muted">Gesichert werden nur die Einstellungen des Bots. Nachrichten, Kanäle, Rollen und Mitglieder deines Discord-Servers sind nicht enthalten und können technisch nicht wiederhergestellt werden. Vollständige, verschlüsselte Backups aller Server verwaltet der Betreiber im Administrationsbereich.</p></Panel>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={apply} title="Konfiguration importieren?" text="Die aktuellen Einstellungen der betroffenen Module werden überschrieben. Ältere Versionen bleiben in der Historie." word="IMPORT" />
    </>
  );
}
