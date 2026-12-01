"use client";
import { useState } from "react";
import { useGuild } from "@/components/guild";
import { fmt, PageHead, Pager, Table, Uid, usePaged } from "@/components/data";
import { Badge, Panel, Select } from "@/components/ui";

interface S { id: string; number: number; authorId: string; content: string; status: string; up: number; down: number; createdAt: string; reason: string | null }
export default function Sugg() {
  const { info } = useGuild();
  const [status, setStatus] = useState("");
  const { data, page, pages, setPage } = usePaged<S>(`/guilds/${info.guild.id}/suggestions`, { status });
  return (
    <>
      <PageHead title="Vorschläge" text="Status setzt das Team mit /suggestion auf Discord." action={<Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-48"><option value="">Alle</option>{["open", "review", "planned", "accepted", "denied", "implemented"].map((s) => <option key={s}>{s}</option>)}</Select>} />
      <Panel><Table rows={data?.items} rowKey={(r) => r.id} empty="Noch keine Vorschläge." cols={[
        { h: "#", c: (r) => <b>{r.number}</b> }, { h: "Vorschlag", c: (r) => <p className="max-w-md">{r.content}</p> }, { h: "Von", c: (r) => <Uid id={r.authorId} /> },
        { h: "👍/👎", c: (r) => `${r.up} / ${r.down}` }, { h: "Status", c: (r) => <Badge tone={r.status === "accepted" || r.status === "implemented" ? "ok" : r.status === "denied" ? "err" : "brand"}>{r.status}</Badge> }, { h: "Datum", c: (r) => fmt(r.createdAt) },
      ]} /><Pager page={page} pages={pages} setPage={setPage} /></Panel>
    </>
  );
}
