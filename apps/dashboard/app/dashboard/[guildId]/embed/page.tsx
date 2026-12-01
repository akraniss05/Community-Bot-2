"use client";
import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Plus, Trash2, Undo2, Upload } from "lucide-react";
import { brandedFooter, validateEmbed } from "@liverylab/shared";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { ChannelPicker } from "@/components/pickers";
import { DiscordMessagePreview } from "@/components/discord-preview";
import { PageHead } from "@/components/data";
import { Button, Input, Panel, Select, Textarea, Toggle, useToast } from "@/components/ui";

interface E { content: string; title: string; description: string; url: string; color: string; author: string; thumbnail: string; image: string; footer: string; timestamp: boolean; fields: { name: string; value: string; inline: boolean }[]; buttons: { label: string; url: string }[] }
const blank: E = { content: "", title: "Ankündigung", description: "Schreibe hier deinen Text. **Fett** funktioniert.", url: "", color: "#8B5CF6", author: "", thumbnail: "", image: "", footer: "", timestamp: false, fields: [], buttons: [] };
const KEY = "ll-embed-templates";
const loadT = (): Record<string, E> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
const saveT = (t: Record<string, E>) => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* Speicher nicht verfügbar */ } };

export default function EmbedBuilder() {
  const { info } = useGuild();
  const toast = useToast();
  const [e, setE] = useState<E>(blank);
  const [past, setPast] = useState<E[]>([]);
  const [channel, setChannel] = useState<string | null>(null);
  const [tpls, setTpls] = useState<Record<string, E>>({});
  const [tplName, setTplName] = useState("");
  useEffect(() => setTpls(loadT()), []);
  const set = (p: Partial<E>) => { setPast((h) => [...h.slice(-30), e]); setE({ ...e, ...p }); };
  const errors = useMemo(() => validateEmbed({ title: e.title, description: e.description, fields: e.fields, footer: { text: brandedFooter(e.footer) }, author: e.author ? { name: e.author } : null }), [e]);
  const send = async () => {
    if (!channel) return toast("err", "Bitte einen Kanal wählen.");
    const clean = Object.fromEntries(Object.entries(e).filter(([, v]) => v !== ""));
    try { await api(`/guilds/${info.guild.id}/embed/send`, { method: "POST", json: { channelId: channel, embed: clean } }); toast("ok", "Embed veröffentlicht."); } catch (err) { toast("err", (err as Error).message); }
  };
  const exportJson = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(e, null, 2)], { type: "application/json" })); a.download = "embed.json"; a.click(); };
  const importJson = (f: File) => f.text().then((t) => { try { set({ ...blank, ...JSON.parse(t) }); toast("ok", "Vorlage importiert."); } catch { toast("err", "Datei ist kein gültiges Embed-JSON."); } });
  return (
    <>
      <PageHead title="Embed-Builder" text="Gestalte Nachrichten mit Live-Vorschau. Das Branding im Footer bleibt immer erhalten." />
      <div className="grid gap-6 xl:grid-cols-[1fr_minmax(0,520px)]">
        <div className="space-y-6">
          <Panel title="Inhalt" action={<Button size="sm" variant="ghost" disabled={!past.length} onClick={() => { setE(past[past.length - 1]!); setPast(past.slice(0, -1)); }}><Undo2 className="h-4 w-4" />Rückgängig</Button>}>
            <div className="grid gap-4">
              <label className="text-sm">Text über dem Embed<Input className="mt-1" maxLength={2000} value={e.content} onChange={(x) => set({ content: x.target.value })} /></label>
              <div className="grid gap-4 sm:grid-cols-[1fr_auto]"><label className="text-sm">Titel<Input className="mt-1" maxLength={256} value={e.title} onChange={(x) => set({ title: x.target.value })} /></label><label className="text-sm">Farbe<input type="color" className="mt-1 block h-10 w-16 rounded-lg border border-line bg-bg2" value={e.color} onChange={(x) => set({ color: x.target.value })} /></label></div>
              <label className="text-sm">Beschreibung<Textarea className="mt-1 min-h-32" maxLength={4096} value={e.description} onChange={(x) => set({ description: x.target.value })} /></label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm">Autor<Input className="mt-1" maxLength={256} value={e.author} onChange={(x) => set({ author: x.target.value })} /></label>
                <label className="text-sm">Footer-Text (vor Branding)<Input className="mt-1" maxLength={1900} value={e.footer} onChange={(x) => set({ footer: x.target.value })} /></label>
                <label className="text-sm">Thumbnail-URL (https)<Input className="mt-1" value={e.thumbnail} onChange={(x) => set({ thumbnail: x.target.value })} /></label>
                <label className="text-sm">Bild-/Banner-URL (https)<Input className="mt-1" value={e.image} onChange={(x) => set({ image: x.target.value })} /></label>
              </div>
              <label className="flex items-center justify-between text-sm">Zeitstempel anzeigen<Toggle checked={e.timestamp} onChange={(v) => set({ timestamp: v })} label="Zeitstempel" /></label>
            </div>
          </Panel>
          <Panel title={`Felder (${e.fields.length}/25)`} action={<Button size="sm" variant="outline" disabled={e.fields.length >= 25} onClick={() => set({ fields: [...e.fields, { name: "Feld", value: "Wert", inline: true }] })}><Plus className="h-4 w-4" />Feld</Button>}>
            <div className="space-y-3">{e.fields.map((f, k) => (
              <div key={k} className="grid gap-2 rounded-xl bg-bg2 p-3 sm:grid-cols-[1fr_1.4fr_auto_auto] sm:items-center">
                <Input aria-label="Feldname" maxLength={256} value={f.name} onChange={(x) => set({ fields: e.fields.map((y, j) => (j === k ? { ...y, name: x.target.value } : y)) })} />
                <Input aria-label="Feldwert" maxLength={1024} value={f.value} onChange={(x) => set({ fields: e.fields.map((y, j) => (j === k ? { ...y, value: x.target.value } : y)) })} />
                <label className="flex items-center gap-2 text-xs text-muted"><Toggle checked={f.inline} onChange={(v) => set({ fields: e.fields.map((y, j) => (j === k ? { ...y, inline: v } : y)) })} label="Nebeneinander" />Inline</label>
                <Button size="sm" variant="ghost" aria-label="Feld entfernen" onClick={() => set({ fields: e.fields.filter((_, j) => j !== k) })}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}</div>
          </Panel>
          <Panel title={`Link-Buttons (${e.buttons.length}/5)`} action={<Button size="sm" variant="outline" disabled={e.buttons.length >= 5} onClick={() => set({ buttons: [...e.buttons, { label: "Website", url: "https://" }] })}><Plus className="h-4 w-4" />Button</Button>}>
            <div className="space-y-2">{e.buttons.map((b, k) => (
              <div key={k} className="flex gap-2"><Input aria-label="Beschriftung" maxLength={80} value={b.label} onChange={(x) => set({ buttons: e.buttons.map((y, j) => (j === k ? { ...y, label: x.target.value } : y)) })} /><Input aria-label="URL" value={b.url} onChange={(x) => set({ buttons: e.buttons.map((y, j) => (j === k ? { ...y, url: x.target.value } : y)) })} /><Button size="sm" variant="ghost" aria-label="Entfernen" onClick={() => set({ buttons: e.buttons.filter((_, j) => j !== k) })}><Trash2 className="h-4 w-4" /></Button></div>
            ))}</div>
          </Panel>
        </div>
        <div className="space-y-6 xl:sticky xl:top-6 xl:self-start">
          <Panel title="Vorschau"><DiscordMessagePreview content={e.content} title={e.title} text={e.description} color={e.color} image={e.image || undefined} fields={e.fields} footer={e.footer || undefined} buttons={e.buttons} /></Panel>
          {errors.length > 0 && <ul className="rounded-[var(--radius-ctl)] bg-err/10 p-3 text-sm text-err">{errors.map((x) => <li key={x}>{x}</li>)}</ul>}
          <Panel title="Veröffentlichen">
            <ChannelPicker value={channel} onChange={setChannel} />
            <Button className="mt-3 w-full" disabled={errors.length > 0} onClick={send}>Im Kanal veröffentlichen</Button>
          </Panel>
          <Panel title="Vorlagen">
            <div className="flex gap-2"><Input placeholder="Name der Vorlage" value={tplName} onChange={(x) => setTplName(x.target.value)} /><Button variant="outline" disabled={!tplName} onClick={() => { const t = { ...tpls, [tplName]: e }; setTpls(t); saveT(t); toast("ok", "Vorlage gespeichert (in diesem Browser)."); }}>Speichern</Button></div>
            <ul className="mt-3 space-y-1">{Object.keys(tpls).map((n) => (
              <li key={n} className="flex items-center gap-2 text-sm"><button className="flex-1 text-left hover:text-pink" onClick={() => set(tpls[n]!)}>{n}</button>
                <Button size="sm" variant="ghost" aria-label="Duplizieren" onClick={() => { const t = { ...tpls, [`${n} Kopie`]: tpls[n]! }; setTpls(t); saveT(t); }}><Copy className="h-4 w-4" /></Button>
                <Button size="sm" variant="ghost" aria-label="Löschen" onClick={() => { const t = { ...tpls }; delete t[n]; setTpls(t); saveT(t); }}><Trash2 className="h-4 w-4" /></Button></li>
            ))}</ul>
            <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" onClick={exportJson}><Download className="h-4 w-4" />Export</Button>
              <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-ctl)] border border-line px-3 text-sm font-semibold hover:border-purple/60"><Upload className="h-4 w-4" />Import<input type="file" accept="application/json" className="sr-only" onChange={(x) => x.target.files?.[0] && importJson(x.target.files[0])} /></label>
              <Select className="h-8 max-w-36 text-sm" value="" onChange={(x) => x.target.value === "reset" && set(blank)}><option value="">Mehr…</option><option value="reset">Neu beginnen</option></Select>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
