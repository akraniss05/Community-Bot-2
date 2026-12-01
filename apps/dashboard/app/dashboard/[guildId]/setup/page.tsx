"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MODULES, SERVER_TEMPLATES, type ModuleConfig } from "@liverylab/shared";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { ChannelPicker, RolePicker } from "@/components/pickers";
import { Badge, Button, cx, Panel, Select, Toggle, useToast } from "@/components/ui";

type Mods = Record<string, { enabled: boolean; config: ModuleConfig; version: number }>;
const STEPS = ["Server", "Bot", "Berechtigungen", "Sprache", "Moderation", "Sicherheit", "Logs", "Willkommen", "Weitere Module", "Überprüfen", "Fertig"];

export default function Setup() {
  const { info, missingPermissions, setModuleEnabled, reload } = useGuild();
  const toast = useToast();
  const [step, setStep] = useState(2);
  const [mods, setMods] = useState<Mods | null>(null);
  const [orig, setOrig] = useState<Mods | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ modules: { id: string; enabled: boolean; config: ModuleConfig; version: number }[] }>(`/guilds/${info.guild.id}/modules`).then((r) => {
      const m = Object.fromEntries(r.modules.map((x) => [x.id, { enabled: x.enabled, config: x.config, version: x.version }]));
      setMods(m); setOrig(structuredClone(m));
    });
  }, [info.guild.id]);
  if (!mods || !orig) return null;
  const upd = (id: string, patch: Partial<{ enabled: boolean }> & { config?: ModuleConfig }) => setMods({ ...mods, [id]: { ...mods[id]!, ...patch, config: { ...mods[id]!.config, ...(patch.config ?? {}) } } });
  const changed = Object.keys(mods).filter((k) => JSON.stringify(mods[k]) !== JSON.stringify(orig[k]));

  const finish = async () => {
    setBusy(true);
    try {
      for (const id of changed) {
        const m = mods[id]!;
        const r = await api<{ version: number; enabled: boolean }>(`/guilds/${info.guild.id}/modules/${id}`, { method: "PUT", json: { enabled: m.enabled, config: m.config, version: orig[id]!.version } });
        setModuleEnabled(id, r.enabled);
      }
      await api(`/guilds/${info.guild.id}/setup-complete`, { method: "POST" });
      await reload();
      setStep(10);
      toast("ok", "Einrichtung abgeschlossen.");
    } catch (e) { toast("err", (e as Error).message); } finally { setBusy(false); }
  };

  const C = mods;
  const body: Record<number, React.ReactNode> = {
    2: missingPermissions === null ? <p className="text-muted">Berechtigungen konnten nicht geprüft werden.</p> : missingPermissions.length === 0 ? <p className="text-ok">Der Bot hat alle benötigten Berechtigungen.</p> : (
      <div><p className="text-warn">Dem Bot fehlen Berechtigungen. Einige Module funktionieren sonst nicht:</p><ul className="mt-3 flex flex-wrap gap-2">{missingPermissions.map((p) => <li key={p}><Badge tone="warn">{p}</Badge></li>)}</ul><p className="mt-4 text-sm text-muted">Gib der Bot-Rolle diese Rechte in den Servereinstellungen und schiebe sie über die Rollen, die er vergeben soll. Bestehende Rollen und Kanäle verändert der Assistent nicht.</p></div>
    ),
    3: <label className="block max-w-xs text-sm font-medium">Sprache des Bots<Select className="mt-2" value={C.general!.config.language} onChange={(e) => upd("general", { config: { language: e.target.value } })}><option value="de">Deutsch</option><option value="en">English</option></Select></label>,
    4: <div className="grid gap-4"><Row label="Moderation aktivieren"><Toggle checked={C.moderation!.enabled} onChange={(v) => upd("moderation", { enabled: v })} label="Moderation" /></Row><Row label="Moderations-Log"><ChannelPicker value={C.moderation!.config.logChannel} onChange={(v) => upd("moderation", { config: { logChannel: v } })} /></Row><Row label="Automatische Eskalation"><Toggle checked={C.moderation!.config.escalationEnabled} onChange={(v) => upd("moderation", { config: { escalationEnabled: v } })} label="Eskalation" /></Row></div>,
    5: <div className="grid gap-4"><Row label="Anti-Raid"><Toggle checked={C.antiraid!.enabled} onChange={(v) => upd("antiraid", { enabled: v })} label="Anti-Raid" /></Row><Row label="Quarantäne-Rolle"><RolePicker value={C.antiraid!.config.quarantineRole} onChange={(v) => upd("antiraid", { config: { quarantineRole: v } })} /></Row><Row label="Alarm-Kanal"><ChannelPicker value={C.antiraid!.config.alertChannel} onChange={(v) => upd("antiraid", { config: { alertChannel: v } })} /></Row><Row label="AutoMod (startet im Testmodus)"><Toggle checked={C.automod!.enabled} onChange={(v) => upd("automod", { enabled: v })} label="AutoMod" /></Row><Row label="Anti-Nuke"><Toggle checked={C.antinuke!.enabled} onChange={(v) => upd("antinuke", { enabled: v })} label="Anti-Nuke" /></Row></div>,
    6: <div className="grid gap-4"><Row label="Logging aktivieren"><Toggle checked={C.logging!.enabled} onChange={(v) => upd("logging", { enabled: v })} label="Logging" /></Row><Row label="Standard-Log-Kanal"><ChannelPicker value={C.logging!.config.defaultChannel} onChange={(v) => upd("logging", { config: { defaultChannel: v } })} /></Row><Row label="Sicherheits-Logs"><ChannelPicker value={C.logging!.config.securityChannel} onChange={(v) => upd("logging", { config: { securityChannel: v } })} /></Row></div>,
    7: <div className="grid gap-4"><Row label="Willkommensnachrichten"><Toggle checked={C.welcome!.enabled} onChange={(v) => upd("welcome", { enabled: v })} label="Welcome" /></Row><Row label="Willkommenskanal"><ChannelPicker value={C.welcome!.config.welcomeChannel} onChange={(v) => upd("welcome", { config: { welcomeChannel: v } })} /></Row></div>,
    8: (
      <div>
        <p className="mb-3 text-sm text-muted">Oder starte mit einer <Link className="text-pink" href={`/dashboard/${info.guild.id}/templates`}>Vorlage für deinen Servertyp</Link> ({SERVER_TEMPLATES.length} verfügbar).</p>
        <div className="grid gap-2 sm:grid-cols-2">{MODULES.filter((m) => !m.alwaysOn && !["moderation", "antiraid", "automod", "antinuke", "logging", "welcome"].includes(m.id)).map((m) => (
          <label key={m.id} className="flex items-center justify-between gap-3 rounded-lg bg-bg2 px-3 py-2 text-sm ring-1 ring-line">{m.name.de}<Toggle checked={C[m.id]!.enabled} onChange={(v) => upd(m.id, { enabled: v })} label={m.name.de} /></label>
        ))}</div>
      </div>
    ),
    9: changed.length === 0 ? <p className="text-muted">Keine Änderungen. Du kannst die Einrichtung trotzdem abschließen.</p> : (
      <ul className="space-y-2 text-sm">{changed.map((id) => <li key={id} className="flex justify-between rounded-lg bg-bg2 px-3 py-2"><span>{MODULES.find((m) => m.id === id)?.name.de}</span><span className="text-muted">{orig[id]!.enabled !== mods[id]!.enabled ? (mods[id]!.enabled ? "wird aktiviert" : "wird deaktiviert") : "Einstellungen geändert"}</span></li>)}</ul>
    ),
    10: <div><p className="text-ok">Fertig! Dein Server ist eingerichtet.</p><p className="mt-2 text-sm text-muted">Panels für Tickets, Verifizierung oder Rollenmenüs veröffentlichst du auf der jeweiligen Modulseite.</p><Link href={`/dashboard/${info.guild.id}`} className="mt-4 inline-block text-pink">Zur Übersicht</Link></div>,
  };
  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      <ol className="space-y-1 text-sm" aria-label="Schritte">
        {STEPS.map((s, k) => (
          <li key={s} className={cx("flex items-center gap-3 rounded-lg px-3 py-1.5", k === step ? "bg-white/5 text-fg" : k < step ? "text-muted" : "text-muted/60")}>
            <span className={cx("grid h-6 w-6 place-items-center rounded-full text-xs", k < step || k <= 1 ? "bg-ok/20 text-ok" : k === step ? "bg-gradient-to-r from-purple to-pink text-white" : "bg-line")}>{k < step || k <= 1 ? "✓" : k + 1}</span>{s}
          </li>
        ))}
      </ol>
      <Panel title={STEPS[step]}>
        {body[step]}
        {step < 10 && (
          <div className="mt-8 flex justify-between">
            <Button variant="ghost" disabled={step <= 2} onClick={() => setStep(step - 1)}>Zurück</Button>
            {step < 9 ? <Button onClick={() => setStep(step + 1)}>Weiter</Button> : <Button onClick={finish} disabled={busy}>Einrichtung abschließen</Button>}
          </div>
        )}
      </Panel>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm font-medium">{label}</span><div className="min-w-56">{children}</div></div>;
}
