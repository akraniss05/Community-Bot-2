"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { fmt, PageHead, Table, Uid } from "@/components/data";
import { Badge, Button, ConfirmDialog, Panel, Skeleton, useToast } from "@/components/ui";

interface E { id: string; type: string; userId: string | null; details: Record<string, unknown> | null; resolved: boolean; falsePositive: boolean; createdAt: string }
interface Q { userId: string; reason: string; createdAt: string }
const LABEL: Record<string, string> = { raid: "Raid", nuke: "Anti-Nuke", honeypot: "Honeypot", young_account: "Junger Account", suspicious_name: "Verdächtiger Name", automod: "AutoMod" };

export default function Security() {
  const { info, can } = useGuild();
  const toast = useToast();
  const [d, setD] = useState<{ events: E[]; quarantine: Q[]; raidActive: boolean } | null>(null);
  const [endRaid, setEndRaid] = useState(false);
  const load = useCallback(() => api<typeof d>(`/guilds/${info.guild.id}/security`).then(setD), [info.guild.id]);
  useEffect(() => { void load(); }, [load]);
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast("ok", ok); void load(); } catch (e) { toast("err", (e as Error).message); } };
  const b = `/dashboard/${info.guild.id}/m`;
  if (!d) return <Skeleton className="h-96" />;
  return (
    <>
      <PageHead title="Sicherheit" text="Erkannte Bedrohungen, Quarantäne und Fehlalarme." action={d.raidActive && can("MANAGER") ? <Button variant="danger" onClick={() => setEndRaid(true)}>Raid-Modus beenden</Button> : undefined} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <div className="panel p-4"><p className="text-xs text-muted">Status</p><p className="mt-1">{d.raidActive ? <Badge tone="err">Raid-Modus aktiv</Badge> : <Badge tone="ok">Normalbetrieb</Badge>}</p></div>
        <div className="panel p-4"><p className="text-xs text-muted">In Quarantäne</p><p className="mt-1 font-display text-xl">{d.quarantine.length}</p></div>
        <div className="panel p-4"><p className="text-xs text-muted">Offene Ereignisse</p><p className="mt-1 font-display text-xl">{d.events.filter((e) => !e.resolved).length}</p></div>
        <div className="panel flex flex-wrap items-center gap-x-3 gap-y-1 p-4 text-sm">{[["antiraid", "Anti-Raid"], ["antinuke", "Anti-Nuke"], ["honeypot", "Honeypot"], ["verification", "Verifizierung"]].map(([m, l]) => <Link key={m} href={`${b}/${m}`} className="text-pink">{l}</Link>)}</div>
      </div>
      <Panel title="Quarantäne" className="mb-6">
        <Table rows={d.quarantine} rowKey={(r) => r.userId} empty="Niemand in Quarantäne." cols={[
          { h: "Nutzer", c: (r) => <Uid id={r.userId} /> }, { h: "Grund", c: (r) => r.reason }, { h: "Seit", c: (r) => fmt(r.createdAt) },
          { h: "", c: (r) => <Button size="sm" variant="outline" onClick={() => act(() => api(`/guilds/${info.guild.id}/security/release/${r.userId}`, { method: "POST" }), "Mitglied freigegeben, alte Rollen wiederhergestellt.")}>Freigeben</Button> },
        ]} />
      </Panel>
      <Panel title="Ereignisse">
        <Table rows={d.events} rowKey={(r) => r.id} empty="Keine Ereignisse." cols={[
          { h: "Zeit", c: (r) => <span className="text-muted">{fmt(r.createdAt)}</span> }, { h: "Typ", c: (r) => LABEL[r.type] ?? r.type }, { h: "Nutzer", c: (r) => <Uid id={r.userId} /> },
          { h: "Details", c: (r) => <span className="text-xs text-muted">{r.details ? Object.entries(r.details).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" · ").slice(0, 160) : ""}</span> },
          { h: "Status", c: (r) => (r.falsePositive ? <Badge>Fehlalarm</Badge> : r.resolved ? <Badge tone="ok">erledigt</Badge> : <Badge tone="warn">offen</Badge>) },
          { h: "", c: (r) => !r.resolved && <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => act(() => api(`/guilds/${info.guild.id}/security/events/${r.id}`, { method: "POST", json: { resolved: true } }), "Als erledigt markiert.")}>Erledigt</Button><Button size="sm" variant="ghost" onClick={() => act(() => api(`/guilds/${info.guild.id}/security/events/${r.id}`, { method: "POST", json: { resolved: true, falsePositive: true } }), "Als Fehlalarm markiert.")}>Fehlalarm</Button></div> },
        ]} />
      </Panel>
      <ConfirmDialog open={endRaid} onClose={() => setEndRaid(false)} title="Raid-Modus beenden?" text="Neue Mitglieder werden danach wieder normal behandelt." onConfirm={() => act(() => api(`/guilds/${info.guild.id}/security/end-raid`, { method: "POST" }), "Raid-Modus beendet.")} />
    </>
  );
}
