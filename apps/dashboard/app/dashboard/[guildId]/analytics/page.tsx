"use client";
import { useEffect, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import { useGuild } from "@/components/guild";
import { PageHead } from "@/components/data";
import { cx, Empty, Panel, Skeleton } from "@/components/ui";

interface D { date: string; joins: number; leaves: number; messages: number; voiceMinutes: number; cases: number; tickets: number; verifications: number; securityEvents: number; memberCount: number }
interface R { daily: D[]; heatmap: { weekday: number; hour: number; messages: number }[]; totals: Record<string, number> }
const tip = { contentStyle: { background: "#181824", border: "1px solid #262636", borderRadius: 10 }, labelStyle: { color: "#94A3B8" } };
const DAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

export default function Analytics() {
  const { info } = useGuild();
  const [days, setDays] = useState(30);
  const [r, setR] = useState<R | null>(null);
  useEffect(() => { setR(null); api<R>(`/guilds/${info.guild.id}/analytics?days=${days}`).then(setR); }, [info.guild.id, days]);
  const max = Math.max(1, ...(r?.heatmap.map((h) => h.messages) ?? [1]));
  return (
    <>
      <PageHead title="Analytics" text="Zahlen aus den letzten Tagen. Werte werden minütlich gesammelt." action={
        <div className="inline-flex rounded-[var(--radius-ctl)] bg-card p-1 ring-1 ring-line">{[7, 30, 90, 365].map((d) => <button key={d} onClick={() => setDays(d)} className={cx("rounded-lg px-3 py-1 text-sm font-semibold", d === days ? "bg-gradient-to-r from-purple to-pink text-white" : "text-muted")}>{d} T</button>)}</div>
      } />
      {!r ? <Skeleton className="h-80" /> : r.daily.length === 0 ? <Empty title="Noch keine Daten">Statistiken erscheinen, sobald der Bot Aktivität auf dem Server sieht.</Empty> : (
        <div className="space-y-6">
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-panel)] border border-line bg-line sm:grid-cols-4">
            {([["Beitritte", "joins"], ["Austritte", "leaves"], ["Nachrichten", "messages"], ["Voice-Minuten", "voiceMinutes"], ["Verifizierungen", "verifications"], ["Moderationsfälle", "cases"], ["Sicherheitsereignisse", "securityEvents"], ["Boosts", "boosts"]] as const).map(([l, k]) => (
              <div key={k} className="bg-card p-4"><dt className="text-xs text-muted">{l}</dt><dd className="mt-1 font-display text-xl">{(r.totals[k] ?? 0).toLocaleString("de-DE")}</dd></div>
            ))}
          </dl>
          <Panel title="Mitgliederentwicklung">
            <div className="h-64"><ResponsiveContainer><AreaChart data={r.daily}><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#EC4899" stopOpacity={0.5} /><stop offset="1" stopColor="#8B5CF6" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="#262636" vertical={false} /><XAxis dataKey="date" stroke="#94A3B8" fontSize={12} /><YAxis stroke="#94A3B8" fontSize={12} /><Tooltip {...tip} /><Area dataKey="joins" name="Beitritte" stroke="#EC4899" fill="url(#g)" /><Area dataKey="leaves" name="Austritte" stroke="#8B5CF6" fill="transparent" /></AreaChart></ResponsiveContainer></div>
          </Panel>
          <Panel title="Nachrichten pro Tag">
            <div className="h-64"><ResponsiveContainer><BarChart data={r.daily}><CartesianGrid stroke="#262636" vertical={false} /><XAxis dataKey="date" stroke="#94A3B8" fontSize={12} /><YAxis stroke="#94A3B8" fontSize={12} /><Tooltip {...tip} cursor={{ fill: "#ffffff08" }} /><Bar dataKey="messages" name="Nachrichten" fill="#8B5CF6" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
          </Panel>
          <Panel title="Aktivität nach Wochentag und Uhrzeit (UTC)">
            <div className="overflow-x-auto"><table className="text-[10px] text-muted"><tbody>{[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <tr key={d}><td className="pr-2">{DAYS[d]}</td>{Array.from({ length: 24 }, (_, h) => { const v = r.heatmap.find((x) => x.weekday === d && x.hour === h)?.messages ?? 0; return <td key={h} title={`${DAYS[d]} ${h}:00 – ${v} Nachrichten`}><div className="m-[1px] h-5 w-5 rounded-[4px]" style={{ background: v ? `color-mix(in oklab, #EC4899 ${Math.round((v / max) * 100)}%, #1b1b28)` : "#1b1b28" }} /></td>; })}</tr>
            ))}</tbody></table></div>
          </Panel>
        </div>
      )}
    </>
  );
}
