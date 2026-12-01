"use client";
import { useState } from "react";
import { MODULE_MAP, SERVER_TEMPLATES } from "@liverylab/shared";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { PageHead } from "@/components/data";
import { Button, Dialog, useToast } from "@/components/ui";

interface Change { module: string; enabledBefore: boolean; enabledAfter: boolean; changedFields: string[] }
export default function Templates() {
  const { info, reload } = useGuild();
  const toast = useToast();
  const [preview, setPreview] = useState<{ id: string; changes: Change[] } | null>(null);
  const show = async (id: string) => setPreview({ id, changes: (await api<{ changes: Change[] }>(`/guilds/${info.guild.id}/templates/${id}`, { method: "POST", json: { dryRun: true } })).changes });
  const apply = async () => {
    try { const r = await api<{ applied: number }>(`/guilds/${info.guild.id}/templates/${preview!.id}`, { method: "POST", json: { dryRun: false, confirm: "APPLY" } }); toast("ok", `Vorlage übernommen: ${r.applied} Module geändert.`); setPreview(null); await reload(); }
    catch (e) { toast("err", (e as Error).message); }
  };
  return (
    <>
      <PageHead title="Vorlagen" text="Fertige Profile für typische Server. Vor dem Übernehmen siehst du genau, was sich ändert. Nicht enthaltene Einstellungen bleiben unverändert." />
      <div className="grid gap-4 md:grid-cols-2">
        {SERVER_TEMPLATES.map((t) => (
          <div key={t.id} className="panel flex flex-col p-5">
            <h2 className="font-display text-lg">{t.name.de}</h2><p className="mt-1 text-sm text-muted">{t.description.de}</p>
            <p className="mt-3 text-xs text-muted">{Object.keys(t.modules).map((m) => MODULE_MAP.get(m)?.name.de).join(", ")}</p>
            <Button variant="outline" className="mt-4 self-start" onClick={() => show(t.id)}>Vorschau ansehen</Button>
          </div>
        ))}
      </div>
      <Dialog open={!!preview} onClose={() => setPreview(null)} title="Geplante Änderungen" footer={<><Button variant="ghost" onClick={() => setPreview(null)}>Abbrechen</Button><Button disabled={!preview?.changes.length} onClick={apply}>Vorlage übernehmen</Button></>}>
        {preview?.changes.length ? <ul className="max-h-80 space-y-2 overflow-auto">{preview.changes.map((c) => (
          <li key={c.module} className="rounded-lg bg-bg2 p-3"><p className="font-semibold text-fg">{MODULE_MAP.get(c.module)?.name.de}</p>
            <p>{c.enabledBefore !== c.enabledAfter ? (c.enabledAfter ? "wird aktiviert" : "wird deaktiviert") : "bleibt " + (c.enabledAfter ? "aktiv" : "inaktiv")}{c.changedFields.length ? ` · geänderte Felder: ${c.changedFields.join(", ")}` : ""}</p></li>
        ))}</ul> : <p>Diese Vorlage entspricht bereits deiner Konfiguration.</p>}
      </Dialog>
    </>
  );
}
