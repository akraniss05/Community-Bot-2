"use client";
import { useEffect, useState } from "react";
import { SiteFooter, SiteHeader } from "@/components/site";
import { Badge, Skeleton } from "@/components/ui";

interface S { api: boolean; database: boolean; bot: { online: boolean; ping?: number; guilds?: number; uptimeSec?: number }; maintenance: { enabled: boolean; message: string } | null; announcement: { enabled: boolean; text: string } | null; changelog: { version: string; date: string; text: string }[] | null }

export default function Status() {
  const [s, setS] = useState<S | null | "down">(null);
  useEffect(() => { fetch("/api/public/status", { signal: AbortSignal.timeout(15000), cache: "no-store" }).then((r) => { if (!r.ok) throw new Error("Status nicht verfügbar"); return r.json(); }).then((data: S) => { if (typeof data?.api !== "boolean" || typeof data?.database !== "boolean" || typeof data?.bot?.online !== "boolean") throw new Error("Ungültiger Status"); setS(data); }).catch(() => setS("down")); }, []);
  const row = (name: string, ok: boolean, extra?: string) => (
    <div className="flex items-center justify-between border-b border-line py-4 last:border-0"><span>{name}</span><span className="flex items-center gap-3 text-sm text-muted">{extra}<Badge tone={ok ? "ok" : "err"}>{ok ? "Betriebsbereit" : "Gestört"}</Badge></span></div>
  );
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-5 py-14">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Status</h1>
        <div className="panel mt-8 px-6">
          {s === null ? <div className="space-y-3 py-6"><Skeleton className="h-6" /><Skeleton className="h-6" /><Skeleton className="h-6" /></div>
            : s === "down" ? row("API", false)
            : <>{row("API", s.api)}{row("Datenbank", s.database)}{row("Discord-Bot", s.bot.online, s.bot.online ? `${s.bot.ping} ms · ${s.bot.guilds} Server` : undefined)}</>}
        </div>
        {s && s !== "down" && s.maintenance?.enabled && <p className="mt-6 rounded-[var(--radius-ctl)] bg-warn/10 p-4 text-sm text-warn">Wartung: {s.maintenance.message}</p>}
        {s && s !== "down" && s.announcement?.enabled && <p className="mt-6 rounded-[var(--radius-ctl)] bg-purple/10 p-4 text-sm">{s.announcement.text}</p>}
        {s && s !== "down" && !!s.changelog?.length && (
          <section className="mt-12"><h2 className="font-display text-lg">Änderungen</h2>
            <ul className="mt-4 space-y-4">{s.changelog.map((c) => <li key={c.version} className="border-l-2 border-purple/50 pl-4"><p className="font-semibold">{c.version} <span className="text-sm font-normal text-muted">{c.date}</span></p><p className="text-sm text-muted">{c.text}</p></li>)}</ul>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
