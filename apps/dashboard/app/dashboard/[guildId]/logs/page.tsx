"use client";
import { useState } from "react";
import { LOG_EVENT_KEYS } from "@liverylab/shared";
import { useGuild } from "@/components/guild";
import { fmt, PageHead, Pager, Table, Uid, usePaged } from "@/components/data";
import { Input, Panel, Select } from "@/components/ui";

interface L { id: string; event: string; userId: string | null; summary: string; createdAt: string }
export default function Logs() {
  const { info } = useGuild();
  const [event, setEvent] = useState("");
  const [q, setQ] = useState("");
  const { data, page, pages, setPage } = usePaged<L>(`/guilds/${info.guild.id}/logs`, { event, q });
  return (
    <>
      <PageHead title="Aktivität" text="Durchsuchbare Log-Einträge. Gespeichert werden nur Zusammenfassungen, gelöscht nach der eingestellten Frist." />
      <Panel>
        <div className="mb-4 flex flex-wrap gap-2"><Input placeholder="Suchen" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" /><Select value={event} onChange={(e) => setEvent(e.target.value)} className="max-w-xs"><option value="">Alle Ereignisse</option>{LOG_EVENT_KEYS.map((k) => <option key={k}>{k}</option>)}</Select></div>
        <Table rows={data?.items} rowKey={(r) => r.id} empty="Keine Einträge. Aktiviere das Logging-Modul, um Ereignisse zu sammeln." cols={[
          { h: "Zeit", c: (r) => <span className="whitespace-nowrap text-muted">{fmt(r.createdAt)}</span> }, { h: "Ereignis", c: (r) => r.event }, { h: "Nutzer", c: (r) => <Uid id={r.userId} /> }, { h: "Details", c: (r) => r.summary },
        ]} />
        <Pager page={page} pages={pages} setPage={setPage} />
      </Panel>
    </>
  );
}
