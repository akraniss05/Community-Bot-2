"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({ variant = "primary", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" | "outline"; size?: "sm" | "md" }) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-[var(--radius-ctl)] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
        size === "sm" ? "h-8 px-3 text-sm" : "h-10 px-4 text-[15px]",
        variant === "primary" && "bg-gradient-to-r from-purple to-pink text-white hover:brightness-110",
        variant === "ghost" && "text-muted hover:text-fg hover:bg-white/5",
        variant === "outline" && "border border-line text-fg hover:border-purple/60 hover:bg-purple/5",
        variant === "danger" && "bg-err/15 text-err border border-err/30 hover:bg-err/25",
        className,
      )}
    />
  );
}

const field = "w-full rounded-[var(--radius-ctl)] bg-bg2 border border-line px-3 text-[15px] text-fg placeholder:text-muted/60 focus:border-purple focus:outline-none transition-colors";
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(field, "h-10", className)} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(field, "py-2 min-h-24 resize-y", className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(field, "h-10 pr-8", className)} />;

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx("relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50", checked ? "bg-gradient-to-r from-purple to-pink" : "bg-line")}>
      <span className={cx("absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white transition-transform", checked ? "translate-x-[22px]" : "translate-x-0.5")} />
    </button>
  );
}

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "ok" | "warn" | "err" | "brand"; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
      tone === "neutral" && "bg-white/5 text-muted", tone === "ok" && "bg-ok/15 text-ok", tone === "warn" && "bg-warn/15 text-warn",
      tone === "err" && "bg-err/15 text-err", tone === "brand" && "bg-purple/15 text-[#c4b5fd]")}>{children}</span>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cx("skeleton", className)} aria-hidden />;

export function Panel({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("panel p-5 sm:p-6", className)}>
      {(title || action) && <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-display text-[15px] font-medium tracking-tight">{title}</h2>{action}</div>}
      {children}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="rounded-[var(--radius-panel)] border border-dashed border-line px-6 py-10 text-center"><p className="font-medium">{title}</p>{children && <div className="mt-2 text-sm text-muted">{children}</div>}</div>;
}

// ---------- Toasts ----------
type Toast = { id: number; kind: "ok" | "err" | "info"; text: string };
const ToastCtx = createContext<(kind: Toast["kind"], text: string) => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const n = useRef(0);
  const push = useCallback((kind: Toast["kind"], text: string) => {
    const id = ++n.current;
    setItems((x) => [...x, { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === "err" ? 7000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="panel glow flex items-start gap-3 px-4 py-3 text-sm">
            {t.kind === "ok" ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-ok" /> : t.kind === "err" ? <XCircle className="mt-0.5 h-4 w-4 text-err" /> : <Info className="mt-0.5 h-4 w-4 text-purple" />}
            <p className="flex-1">{t.text}</p>
            <button aria-label="Schließen" onClick={() => setItems((x) => x.filter((y) => y.id !== t.id))} className="text-muted hover:text-fg"><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Dialog ----------
export function Dialog({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal aria-label={title} className="panel glow w-full max-w-lg p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-lg">{title}</h2>
        <div className="mt-3 text-sm text-muted">{children}</div>
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

/** Bestätigung mit Eingabe eines Wortes für kritische Aktionen. */
export function ConfirmDialog({ open, onClose, onConfirm, title, text, word, danger }: { open: boolean; onClose: () => void; onConfirm: () => void; title: string; text: ReactNode; word?: string; danger?: boolean }) {
  const [v, setV] = useState("");
  useEffect(() => { if (open) setV(""); }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title={title} footer={<>
      <Button variant="ghost" onClick={onClose}>Abbrechen</Button>
      <Button variant={danger ? "danger" : "primary"} disabled={!!word && v !== word} onClick={() => { onConfirm(); onClose(); }}>Bestätigen</Button>
    </>}>
      <div>{text}</div>
      {word && <label className="mt-4 block text-fg">Zum Bestätigen <b>{word}</b> eingeben<Input className="mt-2" value={v} onChange={(e) => setV(e.target.value)} autoFocus /></label>}
    </Dialog>
  );
}

export function BrandMark({ small }: { small?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <img src="/brand/logo-64.png" alt="" width={small ? 28 : 36} height={small ? 28 : 36} className={cx("rounded-full ring-1 ring-purple/50", small ? "h-7 w-7" : "h-9 w-9")} />
      {!small && <span className="font-display text-[15px] font-semibold tracking-tight">Livery<span className="text-[#22D3EE]">Lab</span></span>}
    </span>
  );
}

export const BrandFooter = ({ className }: { className?: string }) => <p className={cx("text-xs text-muted/70", className)}>LiveryLab Community Bot</p>;
