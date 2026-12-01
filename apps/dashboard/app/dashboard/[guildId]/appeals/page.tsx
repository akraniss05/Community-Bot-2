"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { fmt, PageHead, Table, Uid } from "@/components/data";
import { Badge, Panel } from "@/components/ui";

interface A { id: string; userId: string; content: string; status: string; reviewerId: string | null; createdAt: string; modCase: { caseNumber: number; type: string } }
export default function Appeals() {
  const { info } = useGuild();
  const [items, setItems] = useState<A[] | undefined>();
  useEffect(() => { api<{ items: A[] }>(`/guilds/${info.guild.id}/appeals`).then((r) => setItems(r.items)); }, [info.guild.id]);
  return (
    <>
      <PageHead title="Einsprüche" text="Nutzer legen Einspruch per Button in der DM ein. Entschieden wird im Einspruchs-Kanal auf Discord." />
      <Panel><Table rows={items} rowKey={(r) => r.id} empty="Keine Einsprüche. Lege unter Moderation einen Einspruchs-Kanal fest, um sie zu aktivieren." cols={[
        { h: "Fall", c: (r) => `#${r.modCase.caseNumber} ${r.modCase.type}` }, { h: "Nutzer", c: (r) => <Uid id={r.userId} /> }, { h: "Begründung", c: (r) => <p className="max-w-md whitespace-pre-wrap">{r.content}</p> },
        { h: "Status", c: (r) => <Badge tone={r.status === "accepted" ? "ok" : r.status === "denied" ? "err" : "warn"}>{r.status}</Badge> }, { h: "Datum", c: (r) => fmt(r.createdAt) },
      ]} /></Panel>
    </>
  );
}
