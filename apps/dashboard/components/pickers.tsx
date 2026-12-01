"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { CHANNEL_TYPES, roleColor, useGuild } from "./guild";
import { cx, Input, Select } from "./ui";

type Kind = keyof typeof CHANNEL_TYPES;
const prefix = (t: number) => (t === 2 || t === 13 ? "🔊 " : t === 4 ? "📁 " : "# ");

export function ChannelPicker({ value, onChange, kind = "text", id }: { value: string | null; onChange: (v: string | null) => void; kind?: Kind; id?: string }) {
  const { channels } = useGuild();
  const list = channels.filter((c) => (CHANNEL_TYPES[kind] as readonly number[]).includes(c.type));
  const missing = value && !channels.some((c) => c.id === value);
  return (
    <div>
      <Select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={cx(missing && "border-err")}>
        <option value="">– keiner –</option>
        {missing && <option value={value}>Gelöschter Kanal ({value})</option>}
        {list.map((c) => <option key={c.id} value={c.id}>{prefix(c.type)}{c.name}</option>)}
      </Select>
      {missing && <p className="mt-1 text-xs text-err">Dieser Kanal existiert nicht mehr.</p>}
    </div>
  );
}

export function RolePicker({ value, onChange, id }: { value: string | null; onChange: (v: string | null) => void; id?: string }) {
  const { roles } = useGuild();
  const missing = value && !roles.some((r) => r.id === value);
  return (
    <div>
      <Select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={cx(missing && "border-err")}>
        <option value="">– keine –</option>
        {missing && <option value={value}>Gelöschte Rolle ({value})</option>}
        {roles.map((r) => <option key={r.id} value={r.id} disabled={r.managed}>@{r.name}{r.managed ? " (Integration)" : ""}</option>)}
      </Select>
      {missing && <p className="mt-1 text-xs text-err">Diese Rolle existiert nicht mehr.</p>}
    </div>
  );
}

function Multi<T extends { id: string; name: string }>({ items, value, onChange, render, max = 100, placeholder }: { items: T[]; value: string[]; onChange: (v: string[]) => void; render: (t: T | undefined, id: string) => React.ReactNode; max?: number; placeholder: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const opts = useMemo(() => items.filter((i) => !value.includes(i.id) && i.name.toLowerCase().includes(q.toLowerCase())).slice(0, 50), [items, value, q]);
  return (
    <div className="rounded-[var(--radius-ctl)] border border-line bg-bg2 p-2 focus-within:border-purple">
      <div className="flex flex-wrap gap-1.5">
        {value.map((id) => (
          <span key={id} className="inline-flex items-center gap-1 rounded-md bg-card px-2 py-1 text-sm ring-1 ring-line">
            {render(items.find((i) => i.id === id), id)}
            <button type="button" aria-label="Entfernen" onClick={() => onChange(value.filter((v) => v !== id))} className="text-muted hover:text-err"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
        {value.length < max && (
          <div className="relative min-w-40 flex-1">
            <Input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} placeholder={placeholder} className="h-8 border-0 bg-transparent px-1" />
            {open && opts.length > 0 && (
              <ul className="absolute z-20 mt-1 max-h-60 w-full min-w-56 overflow-auto rounded-[var(--radius-ctl)] border border-line bg-card p-1 shadow-xl">
                {opts.map((o) => <li key={o.id}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange([...value, o.id]); setQ(""); }} className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-white/5">{render(o, o.id)}</button></li>)}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function RolesPicker({ value, onChange, max }: { value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const { roles } = useGuild();
  return <Multi items={roles.filter((r) => !r.managed)} value={value} onChange={onChange} max={max} placeholder="Rolle suchen…"
    render={(r, id) => r ? <span style={{ color: roleColor(r.color) }}>@{r.name}</span> : <span className="text-err">gelöscht ({id})</span>} />;
}

export function ChannelsPicker({ value, onChange, kind = "any", max }: { value: string[]; onChange: (v: string[]) => void; kind?: Kind; max?: number }) {
  const { channels } = useGuild();
  return <Multi items={channels.filter((c) => (CHANNEL_TYPES[kind] as readonly number[]).includes(c.type))} value={value} onChange={onChange} max={max} placeholder="Kanal suchen…"
    render={(c, id) => c ? <span>{prefix(c.type)}{c.name}</span> : <span className="text-err">gelöscht ({id})</span>} />;
}
