"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MODULES } from "@liverylab/shared";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { fmt } from "@/components/data";
import { Badge, Panel, Skeleton } from "@/components/ui";

interface A { totals: Record<string, number>; daily: { date: string; joins: number; leaves: number; messages: number }[] }
interface Sec { events: { id: string; type: string; createdAt: string; resolved: boolean }[]; raidActive: boolean }

export default function Overview() {
  const { info, can } = useGuild();
  const [a, setA] = useState<A | null>(null);
  const [sec, setSec] = useState<Sec | null>(null);
  useEffect(() => {
    api<A>(`/guilds/${info.guild.id}/analytics?days=7`).then(setA).catch(() => undefined);
    if (can("MODERATOR")) api<Sec>(`/guilds/${info.guild.id}/security`).then(setSec).catch(() => undefined);
  }, [info.guild.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const enabled = info.modules.filter((m) => m.enabled).map((m) => m.id);
  const t = a?.totals;
  const stats: [string, number | undefined][] = [["Mitglieder", info.guild.memberCount], ["Beitritte (7 T)", t?.joins], ["Nachrichten (7 T)", t?.messages], ["Offene Tickets", t?.openTickets], ["Moderationsfälle (7 T)", t?.cases]];
  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-[var(--radius-panel)] border border-line bg-bg2 p-6 sm:p-8">
        <div className="livery pointer-events-none absolute -right-32 inset-y-0 w-[560px] opacity-35" aria-hidden />
        <div className="relative flex items-center gap-4">
          {info.guild.icon ? <img src={info.guild.icon} alt="" className="h-14 w-14 rounded-2xl" /> : null}
          <div><h1 className="font-display text-2xl font-semibold tracking-tight">{info.guild.name}</h1><p className="text-sm text-muted">{enabled.length} von {MODULES.length} Modulen aktiv</p></div>
          {sec && <div className="ml-auto">{sec.raidActive ? <Badge tone="err">Raid-Modus aktiv</Badge> : <Badge tone="ok">Keine aktiven Bedrohungen</Badge>}</div>}
        </div>
        {!info.guild.setupDone && can("MANAGER") && <Link href={`/dashboard/${info.guild.id}/setup`} className="relative mt-5 inline-block text-sm font-semibold text-pink">Einrichtung abschließen</Link>}
      </div>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] border border-line bg-line sm:grid-cols-5">
        {stats.map(([l, v]) => <div key={l} className="bg-card p-4 last:col-span-2 sm:last:col-span-1"><dt className="text-xs text-muted">{l}</dt><dd className="mt-1 font-display text-xl">{v === undefined ? <Skeleton className="h-6 w-14" /> : v.toLocaleString("de-DE")}</dd></div>)}
      </dl>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Module" action={<Link href={`/dashboard/${info.guild.id}/modules`} className="text-sm text-pink">Alle</Link>}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {MODULES.filter((m) => !m.alwaysOn).map((m) => {
              const on = enabled.includes(m.id);
              return <li key={m.id}><Link href={`/dashboard/${info.guild.id}/m/${m.id}`} className="flex items-center justify-between rounded-lg px-3 py-2 text-sm hover:bg-white/5"><span>{m.name.de}</span><span className={`h-1.5 w-1.5 rounded-full ${on ? "bg-ok" : "bg-line"}`} aria-label={on ? "aktiv" : "inaktiv"} /></Link></li>;
            })}
          </ul>
        </Panel>
        {can("MODERATOR") && (
          <Panel title="Letzte Sicherheitsereignisse" action={<Link href={`/dashboard/${info.guild.id}/security`} className="text-sm text-pink">Details</Link>}>
            {!sec ? <Skeleton className="h-32" /> : sec.events.length === 0 ? <p className="text-sm text-muted">Noch keine Ereignisse. Aktiviere Anti-Raid, AutoMod oder Honeypot, um Bedrohungen zu erkennen.</p> : (
              <ul className="space-y-2 text-sm">{sec.events.slice(0, 8).map((e) => <li key={e.id} className="flex justify-between gap-3"><span>{e.type}</span><span className="text-muted">{fmt(e.createdAt)}</span></li>)}</ul>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
