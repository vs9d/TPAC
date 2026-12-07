import { createContext, useCallback, useContext, useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Inbox, Star, X } from "lucide-react";
import { L } from "./i18n";

// ---------------------------------------------------------------- Brand
export function Logo({ size = 34, light = false, word = true }: { size?: number; light?: boolean; word?: boolean }) {
  return (
    <span className="brand" style={{ color: light ? "#fff" : "var(--ink-900)" }}>
      <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden>
        <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3CCFE0" /><stop offset="1" stopColor="#0E97AA" /></linearGradient></defs>
        <rect width="512" height="512" rx="128" fill={light ? "rgba(255,255,255,.08)" : "#0B1220"} />
        <path d="M256 72c64 76 124 152 124 224a124 124 0 0 1-248 0c0-72 60-148 124-224z" fill="url(#lg)" />
        <path d="M176 338h160a14 14 0 0 0 14-14v-20a18 18 0 0 0-12-17l-26-9-24-34a20 20 0 0 0-16-8h-58a20 20 0 0 0-16 8l-24 34-26 9a18 18 0 0 0-12 17v20a14 14 0 0 0 14 14z" fill="#0B1220" />
        <path d="M222 252h68l18 26H204z" fill="#3CCFE0" opacity=".55" />
        <circle cx="206" cy="340" r="19" fill="#0B1220" stroke="#1BB3C6" strokeWidth="7" /><circle cx="306" cy="340" r="19" fill="#0B1220" stroke="#1BB3C6" strokeWidth="7" />
      </svg>
      {word && <span className="word">{L("مركار", "Markar")}</span>}
    </span>
  );
}

// -------------------------------------------------------------- Button
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string; size?: "sm" | "lg"; block?: boolean; loading?: boolean; icon?: ReactNode };
export function Button({ variant = "dark", size, block, loading, icon, children, className = "", disabled, ...rest }: BtnProps) {
  return (
    <button className={`btn ${variant} ${size ?? ""} ${block ? "block" : ""} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? <span className="spin" /> : icon}
      {children}
    </button>
  );
}

/** Button that runs an async action, shows progress and reports errors through the toast system. */
export function ActionButton({ onAction, success, ...p }: BtnProps & { onAction: () => Promise<unknown>; success?: string }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return <Button {...p} loading={busy} onClick={async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await onAction(); if (success) toast.success(success); } catch (err: any) { toast.error(err?.message ?? L("حدث خطأ", "Something went wrong")); } finally { setBusy(false); }
  }} />;
}

export const Spinner = ({ size = 22 }: { size?: number }) => <span className="spin" style={{ width: size, height: size }} />;

export function Field({ label, hint, error, children }: { label?: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return <div className="field">{label && <label>{label}</label>}{children}{error ? <span className="err">{error}</span> : hint ? <span className="hint">{hint}</span> : null}</div>;
}

export const Switch = ({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) =>
  <button type="button" role="switch" aria-checked={on} className={`switch ${on ? "on" : ""}`} disabled={disabled} onClick={() => onChange(!on)} />;

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return <div className="seg">{options.map((o) => <button key={o.value} type="button" className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>;
}

export function Tabs<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[] }) {
  return <div className="tabs">{options.map((o) => <button key={o.value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>;
}

export const Badge = ({ tone = "", children, dot }: { tone?: string; children: ReactNode; dot?: boolean }) =>
  <span className={`badge ${tone}`}>{dot && <span className="dot" />}{children}</span>;

export function Skeleton({ h = 16, w = "100%", r, style }: { h?: number; w?: number | string; r?: number; style?: React.CSSProperties }) {
  return <div className="sk" style={{ height: h, width: w, borderRadius: r, ...style }} />;
}
export const SkeletonCards = ({ n = 3, h = 84 }: { n?: number; h?: number }) =>
  <div className="stack">{Array.from({ length: n }, (_, i) => <Skeleton key={i} h={h} r={20} />)}</div>;

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: ReactNode; text?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><div className="icon-tile">{icon ?? <Inbox size={26} />}</div><h3>{title}</h3>{text && <p className="small">{text}</p>}{action}</div>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <div className="card flat row" style={{ background: "var(--danger-bg)", borderColor: "transparent", color: "var(--danger)" }}>
    <AlertCircle size={20} /><span className="grow small">{message}</span>
    {onRetry && <Button size="sm" variant="secondary" onClick={onRetry}>{L("إعادة المحاولة", "Retry")}</Button>}
  </div>;
}

export function Avatar({ src, name, size }: { src?: string | null; name?: string | null; size?: "lg" }) {
  return <div className={`avatar ${size ?? ""}`} style={src ? { backgroundImage: `url(${src})` } : undefined}>{!src && (name?.trim()?.[0] ?? "؟")}</div>;
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return <span className="stars">{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} fill={i <= Math.round(value) ? "currentColor" : "none"} strokeWidth={1.6} />)}</span>;
}
export function StarInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return <div className="stars input-stars">{[1, 2, 3, 4, 5].map((i) =>
    <button key={i} type="button" className={i <= value ? "on" : ""} onClick={() => onChange(i)} aria-label={`${i}`}><Star size={34} fill={i <= value ? "currentColor" : "none"} /></button>)}</div>;
}

export const Progress = ({ value }: { value: number }) => <div className="progress"><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;

// ------------------------------------------------------ Sheet / Modal
export function Sheet({ open, onClose, title, children, modal = true, wide }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; modal?: boolean; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className={`overlay ${modal ? "modal" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal style={wide ? { width: "min(860px, 100%)" } : undefined}>
        <div className="grab" />
        {title && <div className="sheet-head"><h2>{title}</h2><button className="btn ghost icon" onClick={onClose} aria-label={L("إغلاق", "Close")}><X size={20} /></button></div>}
        {children}
      </div>
    </div>
  );
}

/** Confirmation dialog with an optional required reason (used for every sensitive admin action). */
export function useConfirm() {
  const [state, setState] = useState<{ title: string; text?: string; reason?: boolean; danger?: boolean; confirm?: string; resolve: (v: string | null) => void } | null>(null);
  const [reason, setReason] = useState("");
  const ask = useCallback((o: { title: string; text?: string; reason?: boolean; danger?: boolean; confirm?: string }) =>
    new Promise<string | null>((resolve) => { setReason(""); setState({ ...o, resolve }); }), []);
  const close = (v: string | null) => { state?.resolve(v); setState(null); };
  const node = (
    <Sheet open={!!state} onClose={() => close(null)} title={state?.title}>
      <div className="stack">
        {state?.text && <p className="muted">{state.text}</p>}
        {state?.reason && <Field label={L("السبب (إلزامي)", "Reason (required)")}><textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>}
        <div className="row">
          <Button className="grow" variant={state?.danger ? "danger" : "primary"} disabled={!!state?.reason && reason.trim().length < 3} onClick={() => close(reason.trim() || "ok")}>{state?.confirm ?? L("تأكيد", "Confirm")}</Button>
          <Button className="grow" variant="secondary" onClick={() => close(null)}>{L("تراجع", "Cancel")}</Button>
        </div>
      </div>
    </Sheet>
  );
  return { ask, node };
}

// --------------------------------------------------------------- Toasts
type ToastT = { id: number; kind: "success" | "error" | "info"; title?: string; text: string };
const ToastCtx = createContext<{ success: (t: string, title?: string) => void; error: (t: string) => void; info: (t: string, title?: string) => void }>({ success: () => {}, error: () => {}, info: () => {} });
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastT[]>([]);
  const push = useCallback((kind: ToastT["kind"], text: string, title?: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-2), { id, kind, text, title }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === "error" ? 5000 : 3800);
  }, []);
  const api = { success: (t: string, title?: string) => push("success", t, title), error: (t: string) => push("error", t), info: (t: string, title?: string) => push("info", t, title) };
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} onClick={() => setItems((x) => x.filter((i) => i.id !== t.id))}>
            <span className="ti">{t.kind === "error" ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}</span>
            <div>{t.title && <div className="tt">{t.title}</div>}<div>{t.text}</div></div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ------------------------------------------------------- Rings & gauge (v2)
/** Circular progress ring; `value` is 0..1. Children are centred inside. */
export function Ring({ value, size = 74, stroke = 7, color = "var(--aqua-500)", track = "rgba(17,27,51,.08)", children }:
  { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v)} style={{ opacity: v === 0 ? 0 : 1 }} />
      </svg>
      <div className="in">{children}</div>
    </div>
  );
}

/** Segmented half-circle gauge (fills right-to-left in Arabic). `value` is 0..1. */
export function Gauge({ value, width = 250, segments = 12, thickness = 30, colors = ["#8be6ef", "#12b5cb", "#0b7f90"], children }:
  { value: number; width?: number; segments?: number; thickness?: number; colors?: string[]; children?: ReactNode }) {
  const cx = width / 2, rOut = width / 2 - 5, rIn = rOut - thickness, h = width / 2 + 4, cy = h - 2;
  const filled = Math.round(Math.max(0, Math.min(1, value)) * segments);
  const gapDeg = (11 / ((rIn + rOut) / 2)) * (180 / Math.PI);
  const span = (180 - gapDeg * (segments - 1)) / segments;
  const at = (r: number, deg: number) => `${(cx + r * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${(cy - r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const mix = (i: number) => colors[Math.min(colors.length - 1, Math.floor((i / segments) * colors.length))];
  return (
    <div className="gauge" style={{ width, height: h }}>
      <svg width={width} height={h} aria-hidden style={{ transform: rtl ? "scaleX(-1)" : undefined, overflow: "visible" }}>
        {Array.from({ length: segments }).map((_, i) => {
          const a0 = 180 - i * (span + gapDeg), a1 = a0 - span;
          const col = i < filled ? mix(i) : "#e6eaf1";
          return <path key={i} d={`M${at(rOut, a0)}A${rOut} ${rOut} 0 0 1 ${at(rOut, a1)}L${at(rIn, a1)}A${rIn} ${rIn} 0 0 0 ${at(rIn, a0)}Z`}
            fill={col} stroke={col} strokeWidth={5} strokeLinejoin="round" style={{ transition: `fill .4s ${i * 45}ms, stroke .4s ${i * 45}ms` }} />;
        })}
      </svg>
      <div className="read">{children}</div>
    </div>
  );
}
