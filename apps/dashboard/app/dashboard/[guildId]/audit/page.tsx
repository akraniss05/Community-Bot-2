"use client";
import { useGuild } from "@/components/guild";
import { fmt, PageHead, Pager, Table, Uid, usePaged } from "@/components/data";
import { Panel } from "@/components/ui";

interface A { id: string; actorId: string; action: string; target: string | null; details: unknown; createdAt: string }
export default function Audit() {
  const { info } = useGuild();
  const { data, page, pages, setPage } = usePaged<A>(`/guilds/${info.guild.id}/audit`, {});
  return (
    <>
      <PageHead title="Audit-Log" text="Jede Änderung über das Dashboard, mit Person und Zeitpunkt." />
      <Panel><Table rows={data?.items} rowKey={(r) => r.id} cols={[
        { h: "Zeit", c: (r) => fmt(r.createdAt) }, { h: "Person", c: (r) => <Uid id={r.actorId} /> }, { h: "Aktion", c: (r) => r.action }, { h: "Ziel", c: (r) => r.target ?? "—" },
        { h: "Details", c: (r) => <code className="text-xs text-muted">{r.details ? JSON.stringify(r.details).slice(0, 120) : ""}</code> },
      ]} /><Pager page={page} pages={pages} setPage={setPage} /></Panel>
    </>
  );
}
