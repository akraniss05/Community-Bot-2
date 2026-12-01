"use client";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { roleColor, useGuild } from "@/components/guild";
import { fmt, PageHead, Table } from "@/components/data";
import { Badge, Button, Input, Panel } from "@/components/ui";

interface M { id: string; username: string; displayName: string; roles: string[]; joinedAt: string; xp: number; cases: number; quarantined: boolean }
export default function Members() {
  const { info, roles } = useGuild();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<M[] | undefined>([]);
  const [roleFilter, setRoleFilter] = useState("");
  const search = async (e: React.FormEvent) => { e.preventDefault(); if (!q.trim()) return; setRows(undefined); setRows((await api<{ members: M[] }>(`/guilds/${info.guild.id}/members?q=${encodeURIComponent(q.trim())}`)).members); };
  const shown = rows?.filter((m) => !roleFilter || m.roles.includes(roleFilter));
  return (
    <>
      <PageHead title="Mitglieder" text="Suche nach Name. Zeigt Rollen, XP, Moderationsfälle und Quarantäne-Status." />
      <Panel>
        <form onSubmit={search} className="mb-4 flex flex-wrap gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name oder Anfang des Namens" className="max-w-sm" />
          <Button type="submit">Suchen</Button>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="h-10 rounded-[var(--radius-ctl)] border border-line bg-bg2 px-3 text-sm"><option value="">Alle Rollen</option>{roles.map((r) => <option key={r.id} value={r.id}>@{r.name}</option>)}</select>
        </form>
        <Table rows={shown} rowKey={(r) => r.id} empty={q ? "Keine Treffer." : "Gib einen Namen ein, um Mitglieder zu finden."} cols={[
          { h: "Mitglied", c: (r) => <div><p className="font-semibold">{r.displayName}</p><p className="text-xs text-muted">{r.username} · {r.id}</p></div> },
          { h: "Rollen", c: (r) => <div className="flex max-w-xs flex-wrap gap-1">{r.roles.slice(0, 6).map((id) => { const ro = roles.find((x) => x.id === id); return ro ? <span key={id} className="text-xs" style={{ color: roleColor(ro.color) }}>@{ro.name}</span> : null; })}</div> },
          { h: "Beigetreten", c: (r) => fmt(r.joinedAt) }, { h: "XP", c: (r) => r.xp },
          { h: "Fälle", c: (r) => (r.cases ? <Link className="text-pink" href={`/dashboard/${info.guild.id}/cases?user=${r.id}`}>{r.cases}</Link> : 0) },
          { h: "Status", c: (r) => (r.quarantined ? <Badge tone="err">Quarantäne</Badge> : <Badge tone="ok">ok</Badge>) },
        ]} />
      </Panel>
    </>
  );
}
