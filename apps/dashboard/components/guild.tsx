"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { Empty, Skeleton } from "./ui";

export interface Channel { id: string; name: string; type: number; parentId: string | null; position: number }
export interface Role { id: string; name: string; color: number; position: number; managed: boolean }
export interface GuildInfo {
  guild: { id: string; name: string; icon: string | null; memberCount: number; setupDone: boolean };
  level: "ANALYTICS" | "MODERATOR" | "MANAGER" | "ADMIN" | "OWNER";
  modules: { id: string; enabled: boolean }[];
}

interface Ctx { info: GuildInfo; channels: Channel[]; roles: Role[]; missingPermissions: string[] | null; reload: () => Promise<void>; setModuleEnabled: (id: string, on: boolean) => void; can: (l: GuildInfo["level"]) => boolean }
const C = createContext<Ctx | null>(null);
export const useGuild = () => useContext(C)!;

const RANK = ["ANALYTICS", "MODERATOR", "MANAGER", "ADMIN", "OWNER"];

export function GuildProvider({ id, children }: { id: string; children: ReactNode }) {
  const [info, setInfo] = useState<GuildInfo | null>(null);
  const [meta, setMeta] = useState<{ channels: Channel[]; roles: Role[]; missingPermissions: string[] | null }>({ channels: [], roles: [], missingPermissions: null });
  const [err, setErr] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const i = await api<GuildInfo>(`/guilds/${id}`);
      setInfo(i);
      if (RANK.indexOf(i.level) >= 1) setMeta(await api(`/guilds/${id}/discord`).catch(() => ({ channels: [], roles: [], missingPermissions: null })) as never);
    } catch (e) { setErr(e instanceof ApiError ? e.message : "Fehler beim Laden"); }
  }, [id]);
  useEffect(() => { void reload(); }, [reload]);
  if (err) return <div className="p-8"><Empty title="Server nicht verfügbar">{err}</Empty></div>;
  if (!info) return <div className="space-y-4 p-8"><Skeleton className="h-10 w-72" /><Skeleton className="h-48" /></div>;
  return (
    <C.Provider value={{
      info, ...meta, reload,
      setModuleEnabled: (mid, on) => setInfo((x) => x && { ...x, modules: x.modules.map((m) => (m.id === mid ? { ...m, enabled: on } : m)) }),
      can: (l) => RANK.indexOf(info.level) >= RANK.indexOf(l),
    }}>{children}</C.Provider>
  );
}

export const CHANNEL_TYPES = { text: [0, 5, 15], voice: [2, 13], category: [4], any: [0, 2, 4, 5, 13, 15] } as const;
export const roleColor = (c: number) => (c ? `#${c.toString(16).padStart(6, "0")}` : "#94A3B8");
