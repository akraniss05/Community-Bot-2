"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { logout, useMe } from "@/components/session";
import { Badge, BrandFooter, BrandMark, Button, Empty, Skeleton } from "@/components/ui";

interface G { id: string; name: string; icon: string | null; level: string; botPresent: boolean; suspended: boolean; memberCount: number | null; enabledModules: number; openSecurityEvents: number; setupDone: boolean }
const LEVEL: Record<string, string> = { OWNER: "Eigentümer", ADMIN: "Administrator", MANAGER: "Manager", MODERATOR: "Moderator", ANALYTICS: "Analytics" };

export default function Servers() {
  const { me } = useMe();
  const [data, setData] = useState<{ guilds: G[]; inviteUrl: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<{ guilds: G[]; inviteUrl: string }>("/guilds").then(setData).catch((e) => setErr(e.message)); }, []);
  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <header className="flex items-center gap-4">
        <BrandMark />
        <div className="ml-auto flex items-center gap-3">
          {["OWNER", "SUPER_ADMIN", "ADMIN", "SUPPORT"].includes(me.globalRole) && <Link href="/admin" className="text-sm font-semibold text-pink">Administration</Link>}
          {me.avatar && <img src={me.avatar} alt="" className="h-8 w-8 rounded-full" />}
          <Button variant="ghost" size="sm" onClick={logout}>Abmelden</Button>
        </div>
      </header>
      <h1 className="mt-12 font-display text-3xl font-semibold tracking-tight">Deine Server</h1>
      <p className="mt-2 text-muted">Server, auf denen du Rechte hast. Fehlt der Bot, kannst du ihn direkt einladen.</p>
      {err && <p className="mt-6 text-err">{err}</p>}
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {!data && !err && Array.from({ length: 6 }, (_, k) => <Skeleton key={k} className="h-40" />)}
        {data?.guilds.map((g) => (
          <div key={g.id} className={`panel flex flex-col p-5 ${g.botPresent ? "" : "opacity-80"}`}>
            <div className="flex items-center gap-3">
              {g.icon ? <img src={g.icon} alt="" className="h-12 w-12 rounded-2xl" /> : <span className="grid h-12 w-12 place-items-center rounded-2xl bg-bg2 font-display text-sm">{g.name.slice(0, 2)}</span>}
              <div className="min-w-0"><p className="truncate font-semibold">{g.name}</p><p className="text-xs text-muted">{LEVEL[g.level] ?? g.level}{g.memberCount ? ` · ${g.memberCount.toLocaleString("de-DE")} Mitglieder` : ""}</p></div>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {g.suspended ? <Badge tone="err">Gesperrt</Badge> : g.botPresent ? <Badge tone="ok">Bot aktiv</Badge> : <Badge>Bot fehlt</Badge>}
              {g.botPresent && <Badge tone="brand">{g.enabledModules} Module</Badge>}
              {g.openSecurityEvents > 0 && <Badge tone="warn">{g.openSecurityEvents} Sicherheitsereignisse</Badge>}
            </div>
            <div className="mt-auto pt-5">
              {g.botPresent && !g.suspended
                ? <Link href={`/dashboard/${g.id}${g.setupDone ? "" : "/setup"}`} className="inline-flex h-9 w-full items-center justify-center rounded-[var(--radius-ctl)] bg-gradient-to-r from-purple to-pink text-sm font-semibold text-white">{g.setupDone ? "Verwalten" : "Einrichten"}</Link>
                : !g.suspended && <a href={`${data.inviteUrl}&guild_id=${g.id}&disable_guild_select=true`} className="inline-flex h-9 w-full items-center justify-center rounded-[var(--radius-ctl)] border border-line text-sm font-semibold hover:border-purple/60">Bot einladen</a>}
            </div>
          </div>
        ))}
      </div>
      {data && data.guilds.length === 0 && <Empty title="Keine Server gefunden">Du brauchst auf einem Server mindestens das Recht „Server verwalten“ oder eine freigegebene Dashboard-Rolle.</Empty>}
      <BrandFooter className="mt-16" />
    </div>
  );
}
