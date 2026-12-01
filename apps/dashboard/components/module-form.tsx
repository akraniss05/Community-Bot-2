"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, CircleHelp, History, Plus, RotateCcw, Search, Send, Trash2 } from "lucide-react";
import { MODULE_MAP, renderTemplate, type Field, type ModuleConfig } from "@liverylab/shared";
import { api, ApiError } from "@/lib/api";
import { useGuild } from "./guild";
import { ChannelPicker, ChannelsPicker, RolePicker, RolesPicker } from "./pickers";
import { Badge, Button, ConfirmDialog, cx, Dialog, Input, Panel, Select, Skeleton, Textarea, Toggle, useToast } from "./ui";
import { DiscordMessagePreview } from "./discord-preview";

const lang = "de" as const;

function Help({ f }: { f: Field }) {
  if (!f.help) return null;
  return (
    <span className="group relative inline-flex align-middle">
      <CircleHelp className="h-3.5 w-3.5 text-muted" aria-hidden />
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 w-64 -translate-x-1/2 rounded-lg bg-card p-2 text-xs text-fg opacity-0 ring-1 ring-line transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">{f.help[lang]}</span>
    </span>
  );
}

export function FieldInput({ f, value, onChange, idp }: { f: Field; value: unknown; onChange: (v: unknown) => void; idp: string }) {
  const id = `${idp}-${f.key}`;
  switch (f.type) {
    case "boolean": return <Toggle checked={!!value} onChange={onChange} label={f.label[lang]} />;
    case "number":
      return <div className="flex items-center gap-2"><Input id={id} type="number" min={f.min} max={f.max} value={String(value ?? "")} onChange={(e) => onChange(e.target.value === "" ? f.min : Number(e.target.value))} className="max-w-40" />{f.unit && <span className="text-sm text-muted">{f.unit[lang]}</span>}</div>;
    case "string":
      return f.multiline
        ? <Textarea id={id} maxLength={f.maxLength} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
        : <Input id={id} maxLength={f.maxLength} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
    case "select": return <Select id={id} value={String(value)} onChange={(e) => onChange(e.target.value)} className="max-w-sm">{f.options.map((o) => <option key={o.value} value={o.value}>{o.label[lang]}</option>)}</Select>;
    case "multiselect": {
      const v = (value as string[]) ?? [];
      return (
        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {f.options.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white/5">
              <input type="checkbox" className="accent-[#EC4899]" checked={v.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...v, o.value] : v.filter((x) => x !== o.value))} />{o.label[lang]}
            </label>
          ))}
        </div>
      );
    }
    case "color": return <div className="flex items-center gap-2"><input id={id} type="color" value={String(value)} onChange={(e) => onChange(e.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-bg2" /><Input value={String(value)} onChange={(e) => onChange(e.target.value)} className="max-w-32 font-mono" /></div>;
    case "channel": return <ChannelPicker id={id} value={value as string | null} onChange={onChange} kind={f.channelKind} />;
    case "channels": return <ChannelsPicker value={(value as string[]) ?? []} onChange={onChange} kind={f.channelKind} max={f.max} />;
    case "role": return <RolePicker id={id} value={value as string | null} onChange={onChange} />;
    case "roles": return <RolesPicker value={(value as string[]) ?? []} onChange={onChange} max={f.max} />;
    case "stringList": {
      const v = (value as string[]) ?? [];
      return (
        <div className="space-y-2">
          {v.map((s, k) => (
            <div key={k} className="flex gap-2"><Input maxLength={f.maxLength} value={s} onChange={(e) => onChange(v.map((x, j) => (j === k ? e.target.value : x)))} /><Button variant="ghost" size="sm" aria-label="Entfernen" onClick={() => onChange(v.filter((_, j) => j !== k))}><Trash2 className="h-4 w-4" /></Button></div>
          ))}
          {v.length < f.maxItems && <Button variant="outline" size="sm" onClick={() => onChange([...v, ""])}><Plus className="h-4 w-4" />Eintrag hinzufügen</Button>}
        </div>
      );
    }
    case "list": return <ListEditor f={f} value={(value as ModuleConfig[]) ?? []} onChange={onChange} idp={id} />;
  }
}

function defaultsOf(fields: Field[]): ModuleConfig {
  const o: ModuleConfig = {};
  for (const f of fields) o[f.key] = "default" in f ? structuredClone(f.default) : f.type === "channels" || f.type === "roles" || f.type === "list" ? [] : null;
  return o;
}

function ListEditor({ f, value, onChange, idp }: { f: Extract<Field, { type: "list" }>; value: ModuleConfig[]; onChange: (v: ModuleConfig[]) => void; idp: string }) {
  const [open, setOpen] = useState<number | null>(value.length ? null : null);
  const title = (item: ModuleConfig, k: number) => String(item.name ?? item.title ?? item.trigger ?? item.label ?? "") || `${f.itemLabel[lang]} ${k + 1}`;
  return (
    <div className="space-y-2">
      {value.map((item, k) => (
        <div key={k} className="rounded-[14px] border border-line bg-bg2">
          <div className="flex items-center gap-2 px-3 py-2">
            <button type="button" className="flex flex-1 items-center gap-2 text-left text-sm font-semibold" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
              <ChevronDown className={cx("h-4 w-4 text-muted transition-transform", open === k && "rotate-180")} />{title(item, k)}
              {"enabled" in item && !item.enabled && <Badge>aus</Badge>}
            </button>
            <Button variant="ghost" size="sm" disabled={k === 0} onClick={() => { const v = [...value]; [v[k - 1], v[k]] = [v[k]!, v[k - 1]!]; onChange(v); }} aria-label="Nach oben">↑</Button>
            <Button variant="ghost" size="sm" aria-label="Entfernen" onClick={() => onChange(value.filter((_, j) => j !== k))}><Trash2 className="h-4 w-4" /></Button>
          </div>
          {open === k && (
            <div className="grid gap-4 border-t border-line p-4">
              {f.itemFields.map((sf) => (
                <FieldRow key={sf.key} f={sf} value={item[sf.key]} idp={`${idp}-${k}`} onChange={(v) => onChange(value.map((x, j) => (j === k ? { ...x, [sf.key]: v } : x)))} />
              ))}
            </div>
          )}
        </div>
      ))}
      {value.length < f.maxItems && <Button variant="outline" size="sm" onClick={() => { onChange([...value, defaultsOf(f.itemFields)]); setOpen(value.length); }}><Plus className="h-4 w-4" />{f.itemLabel[lang]} hinzufügen</Button>}
    </div>
  );
}

function FieldRow({ f, value, onChange, idp }: { f: Field; value: unknown; onChange: (v: unknown) => void; idp: string }) {
  const inline = f.type === "boolean";
  return (
    <div className={cx(inline ? "flex items-center justify-between gap-4" : "space-y-1.5")}>
      <label htmlFor={`${idp}-${f.key}`} className="flex items-center gap-1.5 text-sm font-medium">{f.label[lang]} <Help f={f} /></label>
      <FieldInput f={f} value={value} onChange={onChange} idp={idp} />
    </div>
  );
}

interface ModuleState { id: string; enabled: boolean; config: ModuleConfig; version: number }

export function ModuleForm({ moduleId }: { moduleId: string }) {
  const def = MODULE_MAP.get(moduleId)!;
  const { info, can, setModuleEnabled } = useGuild();
  const toast = useToast();
  const [saved, setSaved] = useState<ModuleState | null>(null);
  const [draft, setDraft] = useState<ModuleState | null>(null);
  const [expert, setExpert] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<{ version: number; enabled: boolean; changedBy: string; createdAt: string }[] | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const editable = can("MANAGER");

  const load = async () => {
    const r = await api<{ modules: ModuleState[] }>(`/guilds/${info.guild.id}/modules`);
    const m = r.modules.find((x) => x.id === moduleId)!;
    setSaved(m); setDraft(structuredClone(m));
  };
  useEffect(() => { void load(); }, [moduleId]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = useMemo(() => !!saved && !!draft && JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  if (!draft || !saved) return <div className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;

  const set = (k: string, v: unknown) => setDraft({ ...draft, config: { ...draft.config, [k]: v } });
  const save = async () => {
    setBusy(true);
    try {
      const r = await api<ModuleState & { warnings: string[] }>(`/guilds/${info.guild.id}/modules/${moduleId}`, { method: "PUT", json: { enabled: draft.enabled, config: draft.config, version: saved.version } });
      const next = { id: moduleId, enabled: r.enabled, config: r.config, version: r.version };
      setSaved(next); setDraft(structuredClone(next)); setModuleEnabled(moduleId, r.enabled);
      toast("ok", "Einstellungen gespeichert.");
      r.warnings?.forEach((w) => toast("info", w));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) toast("err", "Jemand anderes hat dieses Modul inzwischen geändert. Lade die Seite neu, um die aktuelle Version zu sehen.");
      else toast("err", e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    } finally { setBusy(false); }
  };
  const publish = async () => {
    setBusy(true);
    try {
      const r = await api<{ data?: { url?: string } }>(`/guilds/${info.guild.id}/modules/${moduleId}/publish`, { method: "POST", json: {} });
      toast("ok", `Im Discord veröffentlicht${r.data?.url ? "." : ""}`);
    } catch (e) { toast("err", e instanceof Error ? e.message : "Fehlgeschlagen"); } finally { setBusy(false); }
  };
  const openHistory = async () => setHistory((await api<{ history: typeof history }>(`/guilds/${info.guild.id}/modules/${moduleId}/history`)).history ?? []);
  const restore = async (v: number) => {
    await api(`/guilds/${info.guild.id}/modules/${moduleId}/restore/${v}`, { method: "POST" });
    setHistory(null); await load(); toast("ok", `Version ${v} wiederhergestellt.`);
  };
  const reset = async () => { await api(`/guilds/${info.guild.id}/modules/${moduleId}/reset`, { method: "POST" }); await load(); toast("ok", "Auf Standardwerte zurückgesetzt."); };

  const fields = def.fields.filter((f) => (expert || !f.advanced) && (!q || f.label[lang].toLowerCase().includes(q.toLowerCase())));
  const sections = new Map<string, Field[]>();
  for (const f of fields) { const s = f.section?.[lang] ?? "Einstellungen"; sections.set(s, [...(sections.get(s) ?? []), f]); }
  const hasAdvanced = def.fields.some((f) => f.advanced);

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">{def.name[lang]}</h1>
          <p className="mt-1 text-muted">{def.description[lang]}</p>
        </div>
        {!def.alwaysOn && (
          <label className="panel flex items-center gap-3 px-4 py-3">
            <span className="text-sm font-semibold">{draft.enabled ? "Aktiv" : "Deaktiviert"}</span>
            <Toggle checked={draft.enabled} disabled={!editable} onChange={(v) => setDraft({ ...draft, enabled: v })} label="Modul aktivieren" />
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs"><Search className="absolute left-3 top-3 h-4 w-4 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Einstellung suchen" className="pl-9" /></div>
        {hasAdvanced && <label className="ml-1 flex items-center gap-2 text-sm text-muted"><Toggle checked={expert} onChange={setExpert} label="Expertenmodus" />Expertenmodus</label>}
        <div className="ml-auto flex gap-2">
          {def.publishable && <Button variant="outline" size="sm" disabled={busy || dirty || !saved.enabled || !editable} title={dirty ? "Erst speichern" : undefined} onClick={publish}><Send className="h-4 w-4" />Im Discord veröffentlichen</Button>}
          {editable && <Button variant="ghost" size="sm" onClick={openHistory}><History className="h-4 w-4" />Versionen</Button>}
          {editable && <Button variant="ghost" size="sm" onClick={() => setConfirmReset(true)}><RotateCcw className="h-4 w-4" />Standard</Button>}
        </div>
      </div>

      {!editable && <p className="rounded-[var(--radius-ctl)] bg-warn/10 px-4 py-3 text-sm text-warn">Du kannst diese Einstellungen ansehen, aber nicht ändern.</p>}

      <fieldset disabled={!editable} className="space-y-6">
        {[...sections].map(([title, fs]) => (
          <Panel key={title} title={title}>
            <div className="grid gap-5">{fs.map((f) => <FieldRow key={f.key} f={f} value={draft.config[f.key]} onChange={(v) => set(f.key, v)} idp={moduleId} />)}</div>
          </Panel>
        ))}
        {sections.size === 0 && <p className="text-sm text-muted">Keine Einstellung passt zur Suche.</p>}
      </fieldset>

      {moduleId === "welcome" && (
        <Panel title="Live-Vorschau">
          <DiscordMessagePreview
            text={renderTemplate(String(draft.config.welcomeMessage), { user: "@NeuesMitglied", username: "neuesmitglied", displayname: "Neues Mitglied", server: info.guild.name, membercount: info.guild.memberCount + 1, accountage: "2 Jahre", joindate: new Date().toLocaleDateString("de-DE"), boostcount: 3 })}
            embed={!!draft.config.useEmbed} title={String(draft.config.embedTitle)} color={String(draft.config.embedColor)} image={String(draft.config.bannerUrl || "") || undefined} avatar={!!draft.config.showAvatar}
          />
        </Panel>
      )}

      {dirty && (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
          <div className="panel glow flex w-full max-w-2xl items-center gap-3 px-4 py-3">
            <span className="flex-1 text-sm">Du hast ungespeicherte Änderungen.</span>
            <Button variant="ghost" onClick={() => setDraft(structuredClone(saved))}>Verwerfen</Button>
            <Button onClick={save} disabled={busy}>Änderungen speichern</Button>
          </div>
        </div>
      )}

      <Dialog open={!!history} onClose={() => setHistory(null)} title="Versionshistorie">
        {history?.length ? (
          <ul className="max-h-80 space-y-1 overflow-auto">
            {history.map((h) => (
              <li key={h.version} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-white/5">
                <span className="w-10 font-semibold text-fg">v{h.version}</span>
                <span className="flex-1">{new Date(h.createdAt).toLocaleString("de-DE")} · <span className="font-mono text-xs">{h.changedBy}</span></span>
                {h.version !== saved.version ? <Button size="sm" variant="outline" onClick={() => restore(h.version)}>Wiederherstellen</Button> : <Badge tone="brand">aktuell</Badge>}
              </li>
            ))}
          </ul>
        ) : <p>Noch keine gespeicherten Versionen.</p>}
      </Dialog>
      <ConfirmDialog open={confirmReset} onClose={() => setConfirmReset(false)} onConfirm={reset} title="Auf Standardwerte zurücksetzen?" text="Alle Einstellungen dieses Moduls werden auf die empfohlenen Standardwerte gesetzt. Die aktuelle Version bleibt in der Historie." danger />
    </div>
  );
}
