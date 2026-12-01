/** Nachbildung einer Discord-Nachricht für Live-Vorschauen. Branding-Footer immer sichtbar. */
export function DiscordMessagePreview({ text, embed = true, title, color = "#8B5CF6", image, avatar, fields = [], footer, buttons = [], content }: {
  text?: string; embed?: boolean; title?: string; color?: string; image?: string; avatar?: boolean; fields?: { name: string; value: string; inline?: boolean }[]; footer?: string; buttons?: { label: string }[]; content?: string;
}) {
  const brand = footer ? `${footer} • LiveryLab Community Bot` : "LiveryLab Community Bot";
  const md = (s?: string) => (s ?? "").split(/(\*\*[^*]+\*\*)/g).map((p, k) => (p.startsWith("**") ? <b key={k}>{p.slice(2, -2)}</b> : <span key={k}>{p}</span>));
  return (
    <div className="rounded-xl bg-[#313338] p-4 text-[15px] text-[#dbdee1]">
      <div className="flex gap-3">
        <div className="h-10 w-10 shrink-0 rounded-full bg-gradient-to-br from-purple to-pink" aria-hidden />
        <div className="min-w-0 flex-1">
          <p><span className="font-semibold text-white">LiveryLab</span> <span className="rounded bg-[#5865F2] px-1 text-[10px] font-bold text-white">APP</span> <span className="text-xs text-[#949ba4]">Heute</span></p>
          {content && <p className="mt-0.5 whitespace-pre-wrap">{md(content)}</p>}
          {!embed ? (
            <p className="mt-0.5 whitespace-pre-wrap">{md(text)}<br /><span className="text-xs text-[#949ba4]">LiveryLab Community Bot</span></p>
          ) : (
            <div className="mt-1.5 max-w-[520px] rounded border-l-4 bg-[#2b2d31] p-3" style={{ borderColor: color }}>
              <div className="flex gap-3">
                <div className="min-w-0 flex-1">
                  {title && <p className="font-semibold text-white">{title}</p>}
                  {text && <p className="mt-1 whitespace-pre-wrap text-sm">{md(text)}</p>}
                  {fields.length > 0 && <div className="mt-2 grid grid-cols-3 gap-2">{fields.map((f, k) => <div key={k} className={f.inline ? "" : "col-span-3"}><p className="text-sm font-semibold text-white">{f.name}</p><p className="whitespace-pre-wrap text-sm">{f.value}</p></div>)}</div>}
                </div>
                {avatar && <div className="h-16 w-16 shrink-0 rounded-md bg-[#404249]" aria-label="Avatar" />}
              </div>
              {image && <img src={image} alt="" className="mt-3 max-h-48 w-full rounded object-cover" />}
              <p className="mt-2 text-xs text-[#949ba4]">{brand}</p>
            </div>
          )}
          {buttons.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{buttons.map((b, k) => <span key={k} className="rounded bg-[#4e5058] px-3 py-1.5 text-sm font-medium text-white">{b.label} ↗</span>)}</div>}
        </div>
      </div>
    </div>
  );
}
