"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { logout, useMe } from "@/components/session";
import { fmt, Pager, Table, Uid, usePaged } from "@/components/data";
import { Badge, BrandFooter, BrandMark, Button, ConfirmDialog, cx, Dialog, Input, Panel, Select, Skeleton, Textarea, Toggle, useToast } from "@/components/ui";

const TABS = [["overview", "Übersicht"], ["users", "Benutzer"], ["guilds", "Server"], ["system", "System"], ["backups", "Backups"], ["audit", "Audit-Log"]] as const;
type Tab = (typeof TABS)[number][0];

export default function Admin() {
  const { me } = useMe();
  const [tab, setTab] = useState<Tab>("overview");
  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <header className="flex items-center gap-4"><Link href="/dashboard"><BrandMark /></Link><Badge tone="brand">Administration</Badge><div className="ml-auto flex items-center gap-3 text-sm"><span className="text-muted">{me.username} · {me.globalRole}</span><Button size="sm" variant="ghost" onClick={logout}>Abmelden</Button></div></header>
      <nav className="mt-8 flex gap-1 overflow-x-auto border-b border-line" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("relative whitespace-nowrap px-4 py-2.5 text-sm font-semibold", tab === k ? "text-fg" : "text-muted hover:text-fg")}>{l}{tab === k && <span className="livery-edge absolute inset-x-2 -bottom-px h-0.5 rounded" />}</button>)}
      </nav>
      <div className="mt-8">{tab === "overview" ? <Overview /> : tab === "users" ? <Users /> : tab === "guilds" ? <Guilds /> : tab === "system" ? <System /> : tab === "backups" ? <Backups /> : <AuditTab />}</div>
      <BrandFooter className="mt-16" />
    </div>
  );
}

function Overview() {
  const [o, setO] = useState<Record<string, unknown> | null>(null);
  useEffect(() => { api<Record<string, unknown>>("/admin/overview").then(setO); }, []);
  if (!o) return <Skeleton className="h-64" />;
  const bot = o.bot as Record<string, number> | null;
  const apiS = o.api as Record<string, number>;
  const tiles: [string, React.ReactNode][] = [
    ["Server", o.guilds as number], ["Mitglieder gesamt", (o.members as number).toLocaleString("de-DE")], ["Dashboard-Nutzer", o.users as number], ["Ausstehende Freigaben", <span key="p" className={(o.pending as number) ? "text-warn" : ""}>{o.pending as number}</span>],
    ["Gesperrt", o.banned as number], ["Datenbank", o.database ? <Badge key="d" tone="ok">online</Badge> : <Badge key="d" tone="err">gestört</Badge>], ["Redis", o.redis ? <Badge key="r" tone="ok">online</Badge> : <Badge key="r" tone="warn">nicht verbunden</Badge>],
    ["Bot", bot && Date.now() - bot.updatedAt < 120_000 ? <Badge key="b" tone="ok">online · {bot.ping} ms</Badge> : <Badge key="b" tone="err">offline</Badge>],
    ["Bot-Uptime", bot ? `${Math.round(bot.uptimeSec / 3600)} Std` : "—"], ["Bot-RAM", bot ? `${bot.rssMb} MB` : "—"], ["API-RAM", `${apiS.rssMb} MB`], ["API-Last", `${apiS.load.toFixed(2)} / ${apiS.cpus} CPUs`],
  ];
  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] border border-line bg-line md:grid-cols-4">{tiles.map(([l, v]) => <div key={l} className="bg-card p-4"><dt className="text-xs text-muted">{l}</dt><dd className="mt-1 font-display text-lg">{v}</dd></div>)}</dl>
      <Panel title="Aktive Module (Anzahl Server)"><div className="flex flex-wrap gap-2">{(o.modules as { module: string; guilds: number }[]).map((m) => <Badge key={m.module} tone="brand">{m.module}: {m.guilds}</Badge>)}</div></Panel>
    </div>
  );
}

interface U { id: string; discordId: string; username: string; avatar: string | null; status: string; globalRole: string; createdAt: string; lastLoginAt: string | null; statusReason: string | null; notes: string | null }
function Users() {
  const { me } = useMe();
  const toast = useToast();
  const [status, setStatus] = useState("PENDING");
  const [q, setQ] = useState("");
  const { data, page, pages, setPage, reload } = usePaged<U>("/admin/users", { status, q });
  const [edit, setEdit] = useState<U & { reason?: string; newStatus?: string; newRole?: string; confirm?: string; ticketUrl?: string } | null>(null);
  const [log, setLog] = useState<{ action: string; ip: string | null; createdAt: string }[] | null>(null);
  const quick = async (u: U, s: string) => { try { await api(`/admin/users/${u.id}`, { method: "PATCH", json: { status: s } }); toast("ok", s === "APPROVED" ? `${u.username} freigegeben.` : `${u.username} abgelehnt.`); void reload(); } catch (e) { toast("err", (e as Error).message); } };
  const save = async () => {
    if (!edit) return;
    try {
      await api(`/admin/users/${edit.id}`, { method: "PATCH", json: { ...(edit.newStatus && edit.newStatus !== edit.status ? { status: edit.newStatus, reason: edit.reason, ticketUrl: edit.ticketUrl } : {}), ...(edit.newRole && edit.newRole !== edit.globalRole ? { globalRole: edit.newRole } : {}), notes: edit.notes ?? "", ...(edit.confirm ? { confirm: edit.confirm } : {}) } });
      toast("ok", "Benutzer aktualisiert."); setEdit(null); void reload();
    } catch (e) { toast("err", (e as Error).message); }
  };
  const canEdit = ["OWNER", "SUPER_ADMIN", "ADMIN"].includes(me.globalRole);
  return (
    <Panel>
      <div className="mb-4 flex flex-wrap gap-2"><Input placeholder="Name oder Discord-ID" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" /><Select value={status} onChange={(e) => setStatus(e.target.value)} className="max-w-48"><option value="">Alle</option>{["PENDING", "APPROVED", "REJECTED", "SUSPENDED", "BANNED"].map((s) => <option key={s}>{s}</option>)}</Select></div>
      <Table rows={data?.items} rowKey={(r) => r.id} empty="Keine Benutzer in diesem Status." cols={[
        { h: "Benutzer", c: (r) => <div className="flex items-center gap-2">{r.avatar && <img src={r.avatar} alt="" className="h-7 w-7 rounded-full" />}<div><p className="font-semibold">{r.username}</p><Uid id={r.discordId} /></div></div> },
        { h: "Status", c: (r) => <Badge tone={r.status === "APPROVED" ? "ok" : r.status === "PENDING" ? "warn" : "err"}>{r.status}</Badge> }, { h: "Rolle", c: (r) => r.globalRole },
        { h: "Registriert", c: (r) => fmt(r.createdAt) }, { h: "Letzter Login", c: (r) => fmt(r.lastLoginAt) },
        { h: "", c: (r) => canEdit && r.id !== me.id && <div className="flex gap-1">{r.status === "PENDING" && <><Button size="sm" onClick={() => setEdit({ ...r, newStatus: "APPROVED", newRole: r.globalRole })}>Freigeben</Button><Button size="sm" variant="ghost" onClick={() => quick(r, "REJECTED")}>Ablehnen</Button></>}<Button size="sm" variant="ghost" onClick={() => setEdit({ ...r, newStatus: r.status, newRole: r.globalRole })}>Details</Button><Button size="sm" variant="ghost" onClick={async () => setLog((await api<{ items: typeof log }>(`/admin/users/${r.id}/access-log`)).items)}>Zugriffe</Button></div> },
      ]} />
      <Pager page={page} pages={pages} setPage={setPage} />
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={`Benutzer: ${edit?.username ?? ""}`} footer={<><Button variant="ghost" onClick={async () => { await api(`/admin/users/${edit!.id}/revoke-sessions`, { method: "POST" }).then(() => toast("ok", "Sitzungen widerrufen.")).catch((e) => toast("err", e.message)); }}>Sitzungen widerrufen</Button><Button onClick={save} disabled={edit?.newStatus === "APPROVED" && edit.status !== "APPROVED" && !edit.ticketUrl?.trim()}>Änderungen speichern</Button></>}>
        {edit && <div className="space-y-3 text-fg">
          <label className="block text-sm">Status<Select className="mt-1" value={edit.newStatus} onChange={(e) => setEdit({ ...edit, newStatus: e.target.value })}>{["PENDING", "APPROVED", "REJECTED", "SUSPENDED", "BANNED"].map((s) => <option key={s}>{s}</option>)}</Select></label>
          {edit.newStatus !== edit.status && <label className="block text-sm">Begründung (wird dokumentiert)<Input className="mt-1" value={edit.reason ?? ""} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></label>}
          {edit.newStatus === "APPROVED" && edit.status !== "APPROVED" && <label className="block text-sm">Offenes LiveryLab-Freigabeticket (Discord-Kanallink)<Input className="mt-1" placeholder="https://discord.com/channels/..." value={edit.ticketUrl ?? ""} onChange={(e) => setEdit({ ...edit, ticketUrl: e.target.value })} /><span className="mt-1 block text-xs text-muted">Das Ticket muss dem angemeldeten Nutzer gehören und die Kategorie Dashboard-Freigabe haben.</span></label>}
          {edit.newStatus === "BANNED" && edit.status !== "BANNED" && <label className="block text-sm">Zum Sperren Benutzernamen eingeben: <b>{edit.username}</b><Input className="mt-1" value={edit.confirm ?? ""} onChange={(e) => setEdit({ ...edit, confirm: e.target.value })} /></label>}
          <label className="block text-sm">Globale Rolle<Select className="mt-1" value={edit.newRole} onChange={(e) => setEdit({ ...edit, newRole: e.target.value })}>{["USER", "SUPPORT", "ADMIN", "SUPER_ADMIN"].map((s) => <option key={s}>{s}</option>)}</Select></label>
          <label className="block text-sm">Interne Notizen<Textarea className="mt-1" value={edit.notes ?? ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></label>
        </div>}
      </Dialog>
      <Dialog open={!!log} onClose={() => setLog(null)} title="Zugriffsverlauf">{log?.length ? <ul className="max-h-80 space-y-1 overflow-auto">{log.map((l, k) => <li key={k}>{fmt(l.createdAt)} · {l.action} · <span className="font-mono text-xs">{l.ip}</span></li>)}</ul> : <p>Keine Einträge.</p>}</Dialog>
    </Panel>
  );
}

interface G { id: string; name: string; memberCount: number; botPresent: boolean; suspended: boolean; joinedAt: string; modules: { module: string }[] }
function Guilds() {
  const { me } = useMe();
  const toast = useToast();
  const [q, setQ] = useState("");
  const { data, page, pages, setPage, reload } = usePaged<G>("/admin/guilds", { q });
  const [leave, setLeave] = useState<G | null>(null);
  const suspend = async (g: G) => { try { await api(`/admin/guilds/${g.id}`, { method: "PATCH", json: { suspended: !g.suspended } }); toast("ok", g.suspended ? "Server entsperrt." : "Server gesperrt."); void reload(); } catch (e) { toast("err", (e as Error).message); } };
  return (
    <Panel>
      <Input placeholder="Servername oder ID" value={q} onChange={(e) => setQ(e.target.value)} className="mb-4 max-w-xs" />
      <Table rows={data?.items} rowKey={(r) => r.id} cols={[
        { h: "Server", c: (r) => <div><p className="font-semibold">{r.name}</p><Uid id={r.id} /></div> }, { h: "Mitglieder", c: (r) => r.memberCount.toLocaleString("de-DE") },
        { h: "Status", c: (r) => (r.suspended ? <Badge tone="err">gesperrt</Badge> : r.botPresent ? <Badge tone="ok">aktiv</Badge> : <Badge>Bot entfernt</Badge>) },
        { h: "Module", c: (r) => r.modules.length }, { h: "Seit", c: (r) => fmt(r.joinedAt) },
        { h: "", c: (r) => <div className="flex gap-1"><a className="inline-flex h-8 items-center px-2 text-sm text-pink" href={`/api/admin/guilds/${r.id}/export`}>Export</a>{["OWNER", "SUPER_ADMIN", "ADMIN"].includes(me.globalRole) && <Button size="sm" variant="ghost" onClick={() => suspend(r)}>{r.suspended ? "Entsperren" : "Sperren"}</Button>}{me.globalRole === "OWNER" && r.botPresent && <Button size="sm" variant="danger" onClick={() => setLeave(r)}>Bot entfernen</Button>}</div> },
      ]} />
      <Pager page={page} pages={pages} setPage={setPage} />
      <ConfirmDialog open={!!leave} onClose={() => setLeave(null)} danger word={leave?.name} title="Bot von diesem Server entfernen?" text="Der Bot verlässt den Server. Einstellungen bleiben gespeichert und gelten, wenn er erneut eingeladen wird."
        onConfirm={async () => { try { await api(`/admin/guilds/${leave!.id}/leave`, { method: "POST", json: { confirm: leave!.name } }); toast("ok", "Bot hat den Server verlassen."); void reload(); } catch (e) { toast("err", (e as Error).message); } }} />
    </Panel>
  );
}

function System() {
  const toast = useToast();
  const { me } = useMe();
  const [s, setS] = useState<{ maintenance: { enabled: boolean; message: string }; announcement: { enabled: boolean; text: string; level: "info" | "warning" }; featureFlags: Record<string, boolean>; changelog: { version: string; date: string; text: string }[] } | null>(null);
  const [flag, setFlag] = useState("");
  useEffect(() => { api<Record<string, unknown>>("/admin/system").then((r) => setS({ maintenance: (r.maintenance as never) ?? { enabled: false, message: "" }, announcement: (r.announcement as never) ?? { enabled: false, text: "", level: "info" }, featureFlags: (r.featureFlags as never) ?? {}, changelog: (r.changelog as never) ?? [] })); }, []);
  if (!s) return <Skeleton className="h-64" />;
  const editable = ["OWNER", "SUPER_ADMIN"].includes(me.globalRole);
  const save = async () => { try { await api("/admin/system", { method: "PUT", json: s }); toast("ok", "Systemeinstellungen gespeichert."); } catch (e) { toast("err", (e as Error).message); } };
  return (
    <fieldset disabled={!editable} className="space-y-6">
      <Panel title="Wartungsmodus"><label className="flex items-center justify-between text-sm">Server-Dashboards für Nicht-Admins sperren<Toggle checked={s.maintenance.enabled} onChange={(v) => setS({ ...s, maintenance: { ...s.maintenance, enabled: v } })} label="Wartung" /></label><Input className="mt-3" placeholder="Hinweistext" value={s.maintenance.message} onChange={(e) => setS({ ...s, maintenance: { ...s.maintenance, message: e.target.value } })} /></Panel>
      <Panel title="Globale Ankündigung"><label className="flex items-center justify-between text-sm">Auf der Statusseite anzeigen<Toggle checked={s.announcement.enabled} onChange={(v) => setS({ ...s, announcement: { ...s.announcement, enabled: v } })} label="Ankündigung" /></label><Textarea className="mt-3" value={s.announcement.text} onChange={(e) => setS({ ...s, announcement: { ...s.announcement, text: e.target.value } })} /></Panel>
      <Panel title="Feature-Flags">
        <ul className="space-y-2">{Object.entries(s.featureFlags).map(([k, v]) => <li key={k} className="flex items-center justify-between text-sm"><code>{k}</code><Toggle checked={v} onChange={(x) => setS({ ...s, featureFlags: { ...s.featureFlags, [k]: x } })} label={k} /></li>)}</ul>
        <div className="mt-3 flex gap-2"><Input placeholder="neuer_flag" value={flag} onChange={(e) => setFlag(e.target.value.replace(/[^a-z0-9_]/g, ""))} className="max-w-xs" /><Button variant="outline" disabled={!flag} onClick={() => { setS({ ...s, featureFlags: { ...s.featureFlags, [flag]: false } }); setFlag(""); }}>Hinzufügen</Button></div>
      </Panel>
      <Panel title="Changelog" action={<Button size="sm" variant="outline" onClick={() => setS({ ...s, changelog: [{ version: "0.1.0", date: new Date().toISOString().slice(0, 10), text: "" }, ...s.changelog] })}>Eintrag</Button>}>
        <div className="space-y-3">{s.changelog.map((c, k) => <div key={k} className="grid gap-2 sm:grid-cols-[120px_140px_1fr]"><Input value={c.version} onChange={(e) => setS({ ...s, changelog: s.changelog.map((x, j) => (j === k ? { ...x, version: e.target.value } : x)) })} /><Input value={c.date} onChange={(e) => setS({ ...s, changelog: s.changelog.map((x, j) => (j === k ? { ...x, date: e.target.value } : x)) })} /><Input value={c.text} onChange={(e) => setS({ ...s, changelog: s.changelog.map((x, j) => (j === k ? { ...x, text: e.target.value } : x)) })} /></div>)}</div>
      </Panel>
      {editable ? <Button onClick={save}>Systemeinstellungen speichern</Button> : <p className="text-sm text-muted">Nur Owner und Super-Admins können Systemeinstellungen ändern.</p>}
    </fieldset>
  );
}

interface B { id: string; guildId: string | null; kind: string; fileName: string; sizeBytes: number; createdAt: string; createdBy: string }
function Backups() {
  const toast = useToast();
  const { me } = useMe();
  const [items, setItems] = useState<B[] | undefined>();
  const [restore, setRestore] = useState<{ b: B; guildId: string; module: string; preview?: { module: string; enabled: boolean }[] } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const load = useCallback(() => api<{ items: B[] }>("/admin/backups").then((r) => setItems(r.items)).catch((e) => toast("err", e.message)), [toast]);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast("ok", ok); void load(); } catch (e) { toast("err", (e as Error).message); } };
  return (
    <Panel title="Konfigurations-Backups" action={<Button onClick={() => run(() => api("/admin/backups", { method: "POST", json: {} }), "Backup erstellt.")}>Backup aller Server erstellen</Button>}>
      <p className="mb-4 text-sm text-muted">Verschlüsselt (AES-256-GCM) mit SHA-256-Prüfsumme. Enthält nur Bot-Einstellungen – keine Discord-Inhalte. Datenbank-Backups: siehe docs/BACKUP.md.</p>
      <Table rows={items} rowKey={(r) => r.id} empty="Noch keine Backups." cols={[
        { h: "Datum", c: (r) => fmt(r.createdAt) }, { h: "Umfang", c: (r) => (r.guildId ? <Uid id={r.guildId} /> : "alle Server") }, { h: "Größe", c: (r) => `${(r.sizeBytes / 1024).toFixed(1)} KB` },
        { h: "", c: (r) => <div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => run(() => api(`/admin/backups/${r.id}/verify`, { method: "POST" }), "Backup intakt.")}>Prüfen</Button>{me.globalRole === "OWNER" && <Button size="sm" variant="ghost" onClick={() => setRestore({ b: r, guildId: r.guildId ?? "", module: "" })}>Wiederherstellen</Button>}</div> },
      ]} />
      <Dialog open={!!restore} onClose={() => setRestore(null)} title="Wiederherstellen" footer={<><Button variant="ghost" onClick={async () => { try { const p = await api<{ changes: { module: string; enabled: boolean }[] }>(`/admin/backups/${restore!.b.id}/restore`, { method: "POST", json: { guildId: restore!.guildId, module: restore!.module || undefined, dryRun: true } }); setRestore({ ...restore!, preview: p.changes }); } catch (e) { toast("err", (e as Error).message); } }}>Vorschau</Button><Button disabled={!restore?.preview} onClick={() => setConfirm(true)}>Wiederherstellen</Button></>}>
        {restore && <div className="space-y-3 text-fg">
          <label className="block text-sm">Server-ID<Input className="mt-1" value={restore.guildId} onChange={(e) => setRestore({ ...restore, guildId: e.target.value.trim(), preview: undefined })} /></label>
          <label className="block text-sm">Nur ein Modul (optional)<Input className="mt-1" placeholder="z. B. tickets" value={restore.module} onChange={(e) => setRestore({ ...restore, module: e.target.value.trim(), preview: undefined })} /></label>
          {restore.preview && <p className="text-sm text-muted">{restore.preview.length} Module werden überschrieben: {restore.preview.map((p) => p.module).join(", ")}</p>}
        </div>}
      </Dialog>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} word="RESTORE" danger title="Backup wiederherstellen?" text="Die aktuellen Einstellungen werden überschrieben. Die vorherigen Versionen bleiben in der Historie."
        onConfirm={() => run(() => api(`/admin/backups/${restore!.b.id}/restore`, { method: "POST", json: { guildId: restore!.guildId, module: restore!.module || undefined, dryRun: false, confirm: "RESTORE" } }).then(() => setRestore(null)), "Wiederhergestellt.")} />
    </Panel>
  );
}

function AuditTab() {
  const [action, setAction] = useState("");
  const { data, page, pages, setPage } = usePaged<{ id: string; guildId: string | null; actorId: string; action: string; target: string | null; createdAt: string }>("/admin/audit", { action });
  return (
    <Panel>
      <Input placeholder="Aktion beginnt mit … (z. B. admin.)" value={action} onChange={(e) => setAction(e.target.value)} className="mb-4 max-w-xs" />
      <Table rows={data?.items} rowKey={(r) => r.id} cols={[{ h: "Zeit", c: (r) => fmt(r.createdAt) }, { h: "Person", c: (r) => <Uid id={r.actorId} /> }, { h: "Aktion", c: (r) => r.action }, { h: "Server", c: (r) => <Uid id={r.guildId} /> }, { h: "Ziel", c: (r) => r.target ?? "—" }]} />
      <Pager page={page} pages={pages} setPage={setPage} />
    </Panel>
  );
}
