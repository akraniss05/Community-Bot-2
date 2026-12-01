"use client";
import Link from "next/link";
import { useState } from "react";
import * as Icons from "lucide-react";
import { MODULES, PLANNED_MODULES } from "@liverylab/shared";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { PageHead } from "@/components/data";
import { Badge, Toggle, useToast } from "@/components/ui";

export default function Modules() {
  const { info, can, setModuleEnabled } = useGuild();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const toggle = async (id: string, on: boolean) => {
    setBusy(id);
    try {
      const cur = await api<{ modules: { id: string; version: number }[] }>(`/guilds/${info.guild.id}/modules`);
      await api(`/guilds/${info.guild.id}/modules/${id}`, { method: "PUT", json: { enabled: on, version: cur.modules.find((m) => m.id === id)!.version } });
      setModuleEnabled(id, on);
      toast("ok", on ? "Modul aktiviert." : "Modul deaktiviert.");
    } catch (e) { toast("err", (e as Error).message); } finally { setBusy(null); }
  };
  return (
    <>
      <PageHead title="Module" text="Jedes Modul arbeitet unabhängig. Deaktivierte Module verbrauchen keine Ressourcen." />
      <div className="grid gap-3 md:grid-cols-2">
        {MODULES.filter((m) => !m.alwaysOn).map((m) => {
          const Icon = (Icons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[m.icon] ?? Icons.Box;
          const on = info.modules.find((x) => x.id === m.id)?.enabled ?? false;
          return (
            <div key={m.id} className="panel flex items-center gap-4 p-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-bg2 ring-1 ring-line"><Icon className="h-5 w-5 text-purple" /></span>
              <Link href={`/dashboard/${info.guild.id}/m/${m.id}`} className="min-w-0 flex-1"><p className="font-semibold">{m.name.de}</p><p className="truncate text-sm text-muted">{m.description.de}</p></Link>
              <Toggle checked={on} disabled={!can("MANAGER") || busy === m.id} onChange={(v) => toggle(m.id, v)} label={`${m.name.de} aktivieren`} />
            </div>
          );
        })}
        {PLANNED_MODULES.map((m) => <div key={m.id} className="flex items-center gap-4 rounded-[var(--radius-panel)] border border-dashed border-line p-4 text-muted"><span className="flex-1">{m.name.de}</span><Badge>in Entwicklung</Badge></div>)}
      </div>
    </>
  );
}
