"use client";
import Link from "next/link";
import { useState } from "react";
import { useGuild } from "@/components/guild";
import { fmt, PageHead, Pager, Table, Uid, usePaged } from "@/components/data";
import { Badge, Panel, Select } from "@/components/ui";

interface T { id: string; number: number; ownerId: string; category: string; status: string; priority: string; claimedBy: string | null; createdAt: string; closedAt: string | null; rating: number | null; notes: string[] }
const dur = (s: number | null) => (s == null ? "—" : s < 3600 ? `${Math.round(s / 60)} Min` : `${(s / 3600).toFixed(1)} Std`);

export default function Tickets() {
  const { info } = useGuild();
  const [status, setStatus] = useState("open");
  const [priority, setPriority] = useState("");
  const { data, page, pages, setPage } = usePaged<T>(`/guilds/${info.guild.id}/tickets`, { status, priority });
  const stats = data?.stats as { avgResponseSec: number | null; avgRating: number | null } | undefined;
  return (
    <>
      <PageHead title="Tickets" text="Offene und geschlossene Tickets, Transcripts und Support-Leistung." action={<Link href={`/dashboard/${info.guild.id}/m/tickets`} className="text-sm text-pink">Ticket-Einstellungen</Link>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="panel p-4"><p className="text-xs text-muted">Treffer</p><p className="mt-1 font-display text-xl">{data?.total ?? "…"}</p></div>
        <div className="panel p-4"><p className="text-xs text-muted">Ø erste Antwort</p><p className="mt-1 font-display text-xl">{dur(stats?.avgResponseSec ?? null)}</p></div>
        <div className="panel p-4"><p className="text-xs text-muted">Ø Bewertung</p><p className="mt-1 font-display text-xl">{stats?.avgRating ? `${stats.avgRating.toFixed(1)} / 5` : "—"}</p></div>
      </div>
      <Panel>
        <div className="mb-4 flex gap-2">
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-40"><option value="open">Offen</option><option value="closed">Geschlossen</option><option value="">Alle</option></Select>
          <Select value={priority} onChange={(e) => setPriority(e.target.value)} className="max-w-40"><option value="">Jede Priorität</option>{["low", "normal", "high", "urgent"].map((p) => <option key={p}>{p}</option>)}</Select>
        </div>
        <Table rows={data?.items} rowKey={(r) => r.id} empty="Keine Tickets." cols={[
          { h: "#", c: (r) => <b>{r.number}</b> }, { h: "Kategorie", c: (r) => r.category }, { h: "Ersteller", c: (r) => <Uid id={r.ownerId} /> }, { h: "Bearbeiter", c: (r) => <Uid id={r.claimedBy} /> },
          { h: "Priorität", c: (r) => <Badge tone={r.priority === "urgent" ? "err" : r.priority === "high" ? "warn" : "neutral"}>{r.priority}</Badge> },
          { h: "Erstellt", c: (r) => fmt(r.createdAt) }, { h: "Bewertung", c: (r) => (r.rating ? "⭐".repeat(r.rating) : "—") },
          { h: "", c: (r) => r.status === "closed" && <a className="text-sm text-pink" href={`/api/guilds/${info.guild.id}/tickets/${r.number}/transcript`} target="_blank" rel="noreferrer">Transcript</a> },
        ]} />
        <Pager page={page} pages={pages} setPage={setPage} />
      </Panel>
    </>
  );
}
