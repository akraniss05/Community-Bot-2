"use client";
import { use, useEffect, useState } from "react";
import { SiteFooter, SiteHeader } from "@/components/site";
import { Empty, Skeleton, cx } from "@/components/ui";

interface Row { rank: number; userId: string; xp: number; totalXp: number; level: number; messages: number }
export default function Leaderboard({ params }: { params: Promise<{ guildId: string }> }) {
  const { guildId } = use(params);
  const [period, setPeriod] = useState<"all" | "week" | "month">("all");
  const [data, setData] = useState<{ guild: { name: string; icon: string | null }; items: Row[] } | null | "none">(null);
  useEffect(() => {
    setData(null);
    fetch(`/api/public/leaderboard/${guildId}?period=${period}`).then((r) => (r.ok ? r.json() : "none")).then(setData).catch(() => setData("none"));
  }, [guildId, period]);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-5 py-12">
        {data === "none" ? <Empty title="Keine Rangliste verfügbar">Auf diesem Server ist das Level-System nicht aktiv.</Empty> : (
          <>
            <div className="flex items-center gap-4">
              {data?.guild.icon ? <img src={data.guild.icon} alt="" className="h-14 w-14 rounded-2xl" /> : <div className="h-14 w-14 rounded-2xl bg-card" />}
              <div><h1 className="font-display text-2xl font-semibold">{data ? data.guild.name : "…"}</h1><p className="text-sm text-muted">Rangliste</p></div>
            </div>
            <div className="mt-8 inline-flex rounded-[var(--radius-ctl)] bg-card p-1 ring-1 ring-line" role="tablist">
              {([["all", "Gesamt"], ["month", "Monat"], ["week", "Woche"]] as const).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={period === k} onClick={() => setPeriod(k)} className={cx("rounded-lg px-4 py-1.5 text-sm font-semibold", period === k ? "bg-gradient-to-r from-purple to-pink text-white" : "text-muted hover:text-fg")}>{l}</button>
              ))}
            </div>
            <ol className="mt-6 space-y-2">
              {!data ? Array.from({ length: 6 }, (_, k) => <Skeleton key={k} className="h-14" />) : data.items.length === 0 ? <Empty title="Noch keine XP in diesem Zeitraum" /> : data.items.map((r) => (
                <li key={r.userId} className={cx("panel flex items-center gap-4 px-5 py-3", r.rank <= 3 && "glow")}>
                  <span className={cx("w-8 font-display text-lg", r.rank === 1 ? "text-pink" : r.rank <= 3 ? "text-purple" : "text-muted")}>{r.rank}</span>
                  <span className="flex-1 truncate font-mono text-sm text-muted">ID {r.userId}</span>
                  <span className="text-sm">Level <b>{r.level}</b></span>
                  <span className="w-28 text-right text-sm text-muted">{r.xp.toLocaleString("de-DE")} XP</span>
                </li>
              ))}
            </ol>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
