"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { Button, Empty, Skeleton } from "./ui";

/** Lädt paginierte Listen { items, total }. */
export function usePaged<T>(path: string, params: Record<string, string | undefined>, limit = 25) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: T[]; total: number; [k: string]: unknown } | null>(null);
  const key = JSON.stringify(params);
  const load = useCallback(async () => {
    setData(null);
    const qs = new URLSearchParams({ page: String(page), limit: String(limit), ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)) as Record<string, string> });
    setData(await api(`${path}?${qs}`));
  }, [path, page, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(1); }, [key]);
  return { data, page, setPage, pages: data ? Math.max(1, Math.ceil(data.total / limit)) : 1, reload: load };
}

export function Table<T>({ rows, cols, empty = "Keine Einträge", rowKey }: { rows: T[] | undefined; cols: { h: string; c: (r: T) => ReactNode; className?: string }[]; empty?: string; rowKey: (r: T) => string }) {
  if (!rows) return <div className="space-y-2">{Array.from({ length: 5 }, (_, k) => <Skeleton key={k} className="h-11" />)}</div>;
  if (!rows.length) return <Empty title={empty} />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead><tr className="border-b border-line text-xs text-muted">{cols.map((c) => <th key={c.h} className={`px-3 py-2 font-semibold ${c.className ?? ""}`}>{c.h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={rowKey(r)} className="border-b border-line/60 last:border-0 hover:bg-white/[0.02]">{cols.map((c) => <td key={c.h} className={`px-3 py-2.5 align-top ${c.className ?? ""}`}>{c.c(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function Pager({ page, pages, setPage }: { page: number; pages: number; setPage: (n: number) => void }) {
  if (pages <= 1) return null;
  return <div className="mt-4 flex items-center justify-end gap-2 text-sm text-muted"><Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Zurück</Button>Seite {page} von {pages}<Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Weiter</Button></div>;
}

export const fmt = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "—");
export const Uid = ({ id }: { id: string | null | undefined }) => <span className="font-mono text-xs text-muted">{id ?? "—"}</span>;

export function PageHead({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <div className="mb-6 flex flex-wrap items-end gap-4"><div className="flex-1"><h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>{text && <p className="mt-1 text-muted">{text}</p>}</div>{action}</div>;
}
