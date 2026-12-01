"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import * as Icons from "lucide-react";
import { Menu, X } from "lucide-react";
import { MODULE_MAP } from "@liverylab/shared";
import { useGuild } from "./guild";
import { logout, useMe } from "./session";
import { BrandMark, cx, Input } from "./ui";

type Item = { label: string; href?: string; module?: string; planned?: boolean; icon: keyof typeof Icons; min?: "ANALYTICS" | "MODERATOR" | "MANAGER" };
const NAV: { group: string; items: Item[] }[] = [
  { group: "Übersicht", items: [
    { label: "Dashboard", href: "", icon: "LayoutDashboard", min: "ANALYTICS" }, { label: "Analytics", href: "/analytics", icon: "ChartLine", min: "ANALYTICS" },
    { label: "Aktivität", href: "/logs", icon: "Activity", min: "MODERATOR" }, { label: "Module", href: "/modules", icon: "Blocks", min: "MODERATOR" },
    { label: "Einrichtung", href: "/setup", icon: "Wand2", min: "MANAGER" },
  ] },
  { group: "Community", items: [
    { label: "Welcome & Leave", module: "welcome", icon: "Hand" }, { label: "Mitglieder", href: "/members", icon: "Users", min: "MODERATOR" },
    { label: "Autorollen", module: "autoroles", icon: "UserPlus" }, { label: "Rollenmenüs", module: "rolemenus", icon: "ListChecks" },
    { label: "Level", module: "leveling", icon: "Trophy" }, { label: "Giveaways", href: "/giveaways", icon: "Gift", min: "MODERATOR" },
    { label: "Vorschläge", href: "/suggestions", icon: "Lightbulb", min: "MODERATOR" }, { label: "Geburtstage", module: "birthdays", icon: "Cake" },
    { label: "Sternenboard", module: "starboard", icon: "Star" }, { label: "Counting", module: "counting", icon: "Hash" }, { label: "AFK", module: "afk", icon: "Moon" },
    { label: "Events", planned: true, icon: "CalendarDays" }, { label: "Invite-Tracking", planned: true, icon: "Link" },
  ] },
  { group: "Moderation", items: [
    { label: "Moderation", module: "moderation", icon: "Shield" }, { label: "AutoMod", module: "automod", icon: "ShieldCheck" },
    { label: "Fälle", href: "/cases", icon: "FileText", min: "MODERATOR" }, { label: "Einsprüche", href: "/appeals", icon: "Scale", min: "MODERATOR" },
    { label: "Team-Statistik", href: "/moderators", icon: "BarChart3", min: "MODERATOR" },
  ] },
  { group: "Sicherheit", items: [
    { label: "Übersicht", href: "/security", icon: "ShieldAlert", min: "MODERATOR" }, { label: "Anti-Raid", module: "antiraid", icon: "Siren" },
    { label: "Anti-Nuke", module: "antinuke", icon: "Bomb" }, { label: "Honeypot", module: "honeypot", icon: "Bug" }, { label: "Verifizierung", module: "verification", icon: "BadgeCheck" },
  ] },
  { group: "Voice", items: [{ label: "TempVoice", module: "tempvoice", icon: "Mic" }, { label: "Community Calls", planned: true, icon: "Phone" }] },
  { group: "Support", items: [
    { label: "Tickets", href: "/tickets", icon: "LifeBuoy", min: "MODERATOR" }, { label: "Ticket-Einstellungen", module: "tickets", icon: "Settings2" },
    { label: "Bewerbungen", href: "/applications", icon: "ClipboardList", min: "MODERATOR" }, { label: "Bewerbungsformulare", module: "applications", icon: "FilePen" },
    { label: "Teamlisten", module: "teamlists", icon: "Users" },
  ] },
  { group: "Werkzeuge", items: [
    { label: "Embed-Builder", href: "/embed", icon: "PanelsTopLeft", min: "MANAGER" }, { label: "Custom Commands", module: "customcommands", icon: "Terminal" },
    { label: "Auto-Antworten", module: "autoresponder", icon: "MessageSquareReply" }, { label: "Geplante Nachrichten", module: "scheduled", icon: "CalendarClock" },
    { label: "Statistik-Kanäle", module: "statchannels", icon: "BarChart3" }, { label: "Automatisierungen", planned: true, icon: "Workflow" },
  ] },
  { group: "Einstellungen", items: [
    { label: "Allgemein", module: "general", icon: "Settings" }, { label: "Logging", module: "logging", icon: "ScrollText" },
    { label: "Vorlagen", href: "/templates", icon: "LayoutTemplate", min: "MANAGER" }, { label: "Import & Export", href: "/backup", icon: "ArchiveRestore", min: "MANAGER" },
    { label: "Audit-Log", href: "/audit", icon: "History", min: "MANAGER" },
  ] },
];

export function GuildShell({ children }: { children: ReactNode }) {
  const { info, can } = useGuild();
  const { me } = useMe();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const base = `/dashboard/${info.guild.id}`;
  const enabled = new Map(info.modules.map((m) => [m.id, m.enabled]));

  const nav = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 pt-5"><Link href="/dashboard"><BrandMark /></Link><button className="lg:hidden" aria-label="Menü schließen" onClick={() => setOpen(false)}><X className="h-5 w-5" /></button></div>
      <Link href="/dashboard" className="mx-3 mt-5 flex items-center gap-3 rounded-[14px] bg-bg2 p-3 ring-1 ring-line hover:ring-purple/50">
        {info.guild.icon ? <img src={info.guild.icon} alt="" className="h-9 w-9 rounded-xl" /> : <span className="grid h-9 w-9 place-items-center rounded-xl bg-card font-display text-xs">{info.guild.name.slice(0, 2)}</span>}
        <span className="min-w-0"><span className="block truncate text-sm font-semibold">{info.guild.name}</span><span className="text-xs text-muted">Server wechseln</span></span>
      </Link>
      <div className="mx-3 mt-3"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Navigation durchsuchen" className="h-9 text-sm" aria-label="Navigation durchsuchen" /></div>
      <div className="mt-3 flex-1 overflow-y-auto px-3 pb-4">
        {NAV.map((g) => {
          const items = g.items.filter((it) => !q || it.label.toLowerCase().includes(q.toLowerCase())).filter((it) => it.planned || can(it.min ?? "MODERATOR"));
          if (!items.length) return null;
          return (
            <div key={g.group} className="mt-4">
              <p className="px-2 pb-1 text-xs font-semibold text-muted/70">{g.group}</p>
              <ul>
                {items.map((it) => {
                  const Icon = Icons[it.icon] as React.ComponentType<{ className?: string }>;
                  if (it.planned) return <li key={it.label}><span className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-muted/50" title="In Entwicklung"><Icon className="h-4 w-4" />{it.label}<span className="ml-auto text-[11px]">bald</span></span></li>;
                  const href = it.module ? `${base}/m/${it.module}` : `${base}${it.href}`;
                  const active = it.href === "" ? path === base : path.startsWith(href);
                  const on = it.module ? (MODULE_MAP.get(it.module)?.alwaysOn || enabled.get(it.module)) : null;
                  return (
                    <li key={it.label}>
                      <Link href={href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined}
                        className={cx("relative flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors", active ? "bg-white/[0.06] text-fg" : "text-[#cbd5e1] hover:bg-white/[0.04] hover:text-fg")}>
                        {active && <span className="livery-edge absolute -left-3 top-1 h-[calc(100%-8px)] w-1 rounded-r" aria-hidden />}
                        <Icon className={cx("h-4 w-4", active ? "text-pink" : "text-muted")} />{it.label}
                        {on !== null && <span className={cx("ml-auto h-1.5 w-1.5 rounded-full", on ? "bg-ok" : "bg-line")} aria-label={on ? "aktiv" : "inaktiv"} />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3 border-t border-line p-4">
        {me.avatar && <img src={me.avatar} alt="" className="h-8 w-8 rounded-full" />}
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{me.username}</p><p className="text-xs text-muted">{info.level.toLowerCase()}</p></div>
        {["OWNER", "SUPER_ADMIN", "ADMIN", "SUPPORT"].includes(me.globalRole) && <Link href="/admin" className="text-xs text-pink">Admin</Link>}
        <button onClick={logout} className="text-xs text-muted hover:text-fg">Abmelden</button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_1fr]">
      <aside className="sticky top-0 hidden h-dvh border-r border-line bg-bg2/60 lg:block">{nav}</aside>
      {open && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setOpen(false)}><aside className="h-full w-[290px] bg-bg2" onClick={(e) => e.stopPropagation()}>{nav}</aside></div>}
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur lg:hidden">
          <button aria-label="Menü öffnen" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button><span className="truncate font-semibold">{info.guild.name}</span>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">{children}</main>
        <footer className="mx-auto max-w-6xl px-8 pb-8"><p className="text-xs text-muted/60">LiveryLab Community Bot</p></footer>
      </div>
    </div>
  );
}
