"use client";
import { useState } from "react";
import { useGuild } from "@/components/guild";
import { fmt, PageHead, Pager, Uid, usePaged } from "@/components/data";
import { Badge, Empty, Panel, Select, Skeleton } from "@/components/ui";

interface A { id: string; form: string; userId: string; answers: Record<string, string>; status: string; reviewerId: string | null; createdAt: string }
export default function Apps() {
  const { info } = useGuild();
  const [status, setStatus] = useState("pending");
  const { data, page, pages, setPage } = usePaged<A>(`/guilds/${info.guild.id}/applications`, { status }, 10);
  return (
    <>
      <PageHead title="Bewerbungen" text="Entscheidungen triffst du im Prüfkanal auf Discord; hier siehst du den Verlauf." action={<Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">{[["pending", "Offen"], ["interview", "Interview"], ["waitlist", "Warteliste"], ["accepted", "Angenommen"], ["denied", "Abgelehnt"], ["", "Alle"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>} />
      {!data ? <Skeleton className="h-64" /> : data.items.length === 0 ? <Empty title="Keine Bewerbungen in diesem Status" /> : (
        <div className="space-y-4">{data.items.map((a) => (
          <Panel key={a.id} title={<span>{a.form} · <Uid id={a.userId} /></span>} action={<span className="flex items-center gap-2 text-xs text-muted">{fmt(a.createdAt)}<Badge tone={a.status === "accepted" ? "ok" : a.status === "denied" ? "err" : "warn"}>{a.status}</Badge></span>}>
            <dl className="space-y-3 text-sm">{Object.entries(a.answers).map(([q, v]) => <div key={q}><dt className="text-muted">{q}</dt><dd className="whitespace-pre-wrap">{v}</dd></div>)}</dl>
          </Panel>
        ))}</div>
      )}
      <Pager page={page} pages={pages} setPage={setPage} />
    </>
  );
}
