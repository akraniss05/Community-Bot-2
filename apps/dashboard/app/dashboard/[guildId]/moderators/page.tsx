"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { PageHead, Table, Uid } from "@/components/data";
import { Panel } from "@/components/ui";

export default function Mods() {
  const { info } = useGuild();
  const [rows, setRows] = useState<{ id: string; total: number; by: Record<string, number> }[] | undefined>();
  useEffect(() => {
    api<{ stats: { moderatorId: string; type: string; count: number }[] }>(`/guilds/${info.guild.id}/moderators`).then((r) => {
      const m = new Map<string, { id: string; total: number; by: Record<string, number> }>();
      for (const s of r.stats) { const x = m.get(s.moderatorId) ?? { id: s.moderatorId, total: 0, by: {} }; x.total += s.count; x.by[s.type] = s.count; m.set(s.moderatorId, x); }
      setRows([...m.values()].sort((a, b) => b.total - a.total));
    });
  }, [info.guild.id]);
  const T = ["warn", "timeout", "kick", "ban"];
  return (
    <>
      <PageHead title="Team-Statistik" text="Manuelle Moderationsaktionen pro Teammitglied." />
      <Panel><Table rows={rows} rowKey={(r) => r.id} empty="Noch keine manuellen Aktionen." cols={[{ h: "Moderator", c: (r) => <Uid id={r.id} /> }, { h: "Gesamt", c: (r) => <b>{r.total}</b> }, ...T.map((t) => ({ h: t, c: (r: { by: Record<string, number> }) => r.by[t] ?? 0 }))]} /></Panel>
    </>
  );
}
