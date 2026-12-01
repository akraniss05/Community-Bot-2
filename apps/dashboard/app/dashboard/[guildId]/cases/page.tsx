"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { fmt, PageHead, Pager, Table, Uid, usePaged } from "@/components/data";
import { Badge, Button, Dialog, Input, Panel, Select, Textarea, Toggle, useToast } from "@/components/ui";

interface Case { id: string; caseNumber: number; type: string; userId: string; userTag: string | null; moderatorId: string; reason: string | null; active: boolean; automatic: boolean; evidence: string[]; createdAt: string; expiresAt: string | null }
export default function Cases() {
  const { info } = useGuild();
  const toast = useToast();
  const [userId, setUserId] = useState("");
  const [type, setType] = useState("");
  const { data, page, pages, setPage, reload } = usePaged<Case>(`/guilds/${info.guild.id}/cases`, { userId: /^\d{17,20}$/.test(userId) ? userId : undefined, type });
  const [edit, setEdit] = useState<Case | null>(null);
  const save = async () => {
    if (!edit) return;
    try { await api(`/guilds/${info.guild.id}/cases/${edit.caseNumber}`, { method: "PATCH", json: { reason: edit.reason ?? "", active: edit.active, evidence: edit.evidence.filter(Boolean) } }); toast("ok", `Fall #${edit.caseNumber} gespeichert.`); setEdit(null); void reload(); }
    catch (e) { toast("err", (e as Error).message); }
  };
  return (
    <>
      <PageHead title="Moderationsfälle" text="Alle Maßnahmen mit Fallnummer. Grund, Status und Beweise lassen sich bearbeiten." />
      <Panel>
        <div className="mb-4 flex flex-wrap gap-2">
          <Input placeholder="Nutzer-ID" value={userId} onChange={(e) => setUserId(e.target.value.trim())} className="max-w-xs" />
          <Select value={type} onChange={(e) => setType(e.target.value)} className="max-w-48"><option value="">Alle Typen</option>{["warn", "timeout", "kick", "ban", "softban", "unban", "untimeout"].map((t) => <option key={t}>{t}</option>)}</Select>
        </div>
        <Table rows={data?.items} rowKey={(r) => r.id} cols={[
          { h: "#", c: (r) => <b>{r.caseNumber}</b> }, { h: "Typ", c: (r) => <Badge tone={r.type === "ban" ? "err" : r.type === "warn" ? "warn" : "brand"}>{r.type}</Badge> },
          { h: "Mitglied", c: (r) => <div>{r.userTag ?? ""}<br /><Uid id={r.userId} /></div> }, { h: "Grund", c: (r) => r.reason ?? "—", className: "max-w-xs" },
          { h: "Moderator", c: (r) => (r.automatic ? <Badge>automatisch</Badge> : <Uid id={r.moderatorId} />) }, { h: "Datum", c: (r) => <span className="text-muted">{fmt(r.createdAt)}</span> },
          { h: "Status", c: (r) => (r.active ? <Badge tone="ok">aktiv</Badge> : <Badge>inaktiv</Badge>) }, { h: "", c: (r) => <Button size="sm" variant="ghost" onClick={() => setEdit(structuredClone(r))}>Bearbeiten</Button> },
        ]} />
        <Pager page={page} pages={pages} setPage={setPage} />
      </Panel>
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={`Fall #${edit?.caseNumber ?? ""} bearbeiten`} footer={<><Button variant="ghost" onClick={() => setEdit(null)}>Abbrechen</Button><Button onClick={save}>Fall speichern</Button></>}>
        {edit && <div className="space-y-4 text-fg">
          <label className="block text-sm">Grund<Textarea className="mt-1" value={edit.reason ?? ""} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></label>
          <label className="flex items-center justify-between text-sm">Aktiv (zählt für Eskalation)<Toggle checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Aktiv" /></label>
          <div className="text-sm">Beweise (https-Links){edit.evidence.map((ev, k) => <Input key={k} className="mt-1" value={ev} onChange={(e) => setEdit({ ...edit, evidence: edit.evidence.map((x, j) => (j === k ? e.target.value : x)) })} />)}<Button size="sm" variant="outline" className="mt-2" onClick={() => setEdit({ ...edit, evidence: [...edit.evidence, ""] })}>Beweis hinzufügen</Button></div>
        </div>}
      </Dialog>
    </>
  );
}
