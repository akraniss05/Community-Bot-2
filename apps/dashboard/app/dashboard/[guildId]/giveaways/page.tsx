"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { ChannelPicker, RolesPicker } from "@/components/pickers";
import { fmt, PageHead, Table } from "@/components/data";
import { Badge, Button, Dialog, Input, Panel, Textarea, useToast } from "@/components/ui";

interface G { id: string; prize: string; winnerCount: number; endsAt: string; ended: boolean; paused: boolean; winners: string[]; _count: { entries: number }; drawLog: { pool: number; totalEntries: number } | null }
const empty = { channelId: null as string | null, prize: "", description: "", winnerCount: 1, durationMinutes: 1440, requiredRoles: [] as string[], excludedRoles: [] as string[], minLevel: 0, minMemberDays: 0 };

export default function Giveaways() {
  const { info, can } = useGuild();
  const toast = useToast();
  const [items, setItems] = useState<G[] | undefined>();
  const [form, setForm] = useState<typeof empty | null>(null);
  const load = useCallback(() => api<{ items: G[] }>(`/guilds/${info.guild.id}/giveaways`).then((r) => setItems(r.items)), [info.guild.id]);
  useEffect(() => { void load(); }, [load]);
  const op = async (id: string, o: string) => { try { await api(`/guilds/${info.guild.id}/giveaways/${id}/${o}`, { method: "POST" }); toast("ok", "Erledigt."); void load(); } catch (e) { toast("err", (e as Error).message); } };
  const create = async () => {
    if (!form?.channelId) return toast("err", "Bitte einen Kanal wählen.");
    try { await api(`/guilds/${info.guild.id}/giveaways`, { method: "POST", json: form }); toast("ok", "Giveaway gestartet."); setForm(null); void load(); } catch (e) { toast("err", (e as Error).message); }
  };
  const enabled = info.modules.find((m) => m.id === "giveaways")?.enabled;
  return (
    <>
      <PageHead title="Giveaways" text="Gewinner werden kryptografisch zufällig und gewichtet gezogen; jede Ziehung wird protokolliert." action={<div className="flex gap-2"><Link href={`/dashboard/${info.guild.id}/m/giveaways`} className="inline-flex h-10 items-center px-3 text-sm text-pink">Einstellungen</Link>{can("MANAGER") && <Button disabled={!enabled} title={enabled ? undefined : "Modul ist deaktiviert"} onClick={() => setForm({ ...empty })}>Giveaway erstellen</Button>}</div>} />
      <Panel><Table rows={items} rowKey={(r) => r.id} empty="Noch keine Giveaways." cols={[
        { h: "Gewinn", c: (r) => <b>{r.prize}</b> }, { h: "Teilnehmer", c: (r) => r._count.entries }, { h: "Ende", c: (r) => fmt(r.endsAt) },
        { h: "Status", c: (r) => (r.ended ? <Badge>beendet</Badge> : r.paused ? <Badge tone="warn">pausiert</Badge> : <Badge tone="ok">läuft</Badge>) },
        { h: "Gewinner", c: (r) => <span className="font-mono text-xs text-muted">{r.winners.join(", ") || "—"}{r.drawLog ? ` (Pool ${r.drawLog.pool}, ${r.drawLog.totalEntries} Lose)` : ""}</span> },
        { h: "", c: (r) => can("MANAGER") && <div className="flex gap-1">{!r.ended && <Button size="sm" variant="ghost" onClick={() => op(r.id, r.paused ? "resume" : "pause")}>{r.paused ? "Fortsetzen" : "Pausieren"}</Button>}{!r.ended && <Button size="sm" variant="ghost" onClick={() => op(r.id, "end")}>Beenden</Button>}{r.ended && <Button size="sm" variant="ghost" onClick={() => op(r.id, "reroll")}>Neu ziehen</Button>}</div> },
      ]} /></Panel>
      <Dialog open={!!form} onClose={() => setForm(null)} title="Giveaway erstellen" footer={<><Button variant="ghost" onClick={() => setForm(null)}>Abbrechen</Button><Button onClick={create}>Giveaway starten</Button></>}>
        {form && <div className="space-y-3 text-fg">
          <label className="block text-sm">Kanal<div className="mt-1"><ChannelPicker value={form.channelId} onChange={(v) => setForm({ ...form, channelId: v })} /></div></label>
          <label className="block text-sm">Gewinn<Input className="mt-1" maxLength={200} value={form.prize} onChange={(e) => setForm({ ...form, prize: e.target.value })} /></label>
          <label className="block text-sm">Beschreibung<Textarea className="mt-1" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">Gewinner<Input className="mt-1" type="number" min={1} max={50} value={form.winnerCount} onChange={(e) => setForm({ ...form, winnerCount: Number(e.target.value) })} /></label>
            <label className="text-sm">Dauer (Minuten)<Input className="mt-1" type="number" min={1} value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })} /></label>
            <label className="text-sm">Mindestlevel<Input className="mt-1" type="number" min={0} value={form.minLevel} onChange={(e) => setForm({ ...form, minLevel: Number(e.target.value) })} /></label>
            <label className="text-sm">Mitglied seit (Tage)<Input className="mt-1" type="number" min={0} value={form.minMemberDays} onChange={(e) => setForm({ ...form, minMemberDays: Number(e.target.value) })} /></label>
          </div>
          <div className="text-sm">Benötigte Rollen<div className="mt-1"><RolesPicker value={form.requiredRoles} onChange={(v) => setForm({ ...form, requiredRoles: v })} max={10} /></div></div>
          <div className="text-sm">Ausgeschlossene Rollen<div className="mt-1"><RolesPicker value={form.excludedRoles} onChange={(v) => setForm({ ...form, excludedRoles: v })} max={10} /></div></div>
        </div>}
      </Dialog>
    </>
  );
}
