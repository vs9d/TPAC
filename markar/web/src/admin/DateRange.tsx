import { useState } from "react";
import { L } from "../shared/i18n";
import { fmt, localDay } from "../shared/when";

/**
 * The dates the money pages count from and to. A preset is stored by name so «هالشهر» stays the current month;
 * the choice is kept on this device and shared by the finance pages.
 */
type Preset = "all" | "today" | "yesterday" | "week" | "month" | "last_month" | "custom";
export type Range = { preset: Preset; from: string; to: string };
const KEY = "markar.admin.range";
const PRESETS: [Preset, string, string][] = [
  ["all", "كل الأوقات", "All time"], ["custom", "من يوم إلى يوم", "Custom dates"], ["today", "اليوم", "Today"], ["yesterday", "البارحة", "Yesterday"], ["week", "هالأسبوع", "This week"],
  ["month", "هالشهر", "This month"], ["last_month", "الشهر الفات", "Last month"],
];
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const shift = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function useRange() {
  const [r, set] = useState<Range>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (v && PRESETS.some(([k]) => k === v.preset)) return { preset: v.preset, from: isDay(v.from) ? v.from : "", to: isDay(v.to) ? v.to : "" };
    } catch { /* storage off or an old value */ }
    return { preset: "all", from: "", to: "" };
  });
  const save = (v: Range) => { set(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* ignore */ } };
  return [r, save] as const;
}

/** The two days behind the choice; "" means open. Weeks start on Saturday, as in the daily summary. */
export function rangeDays({ preset, from, to }: Range) {
  const today = localDay(new Date()), first = `${today.slice(0, 7)}-01`;
  switch (preset) {
    case "today": return { from: today, to: today };
    case "yesterday": return { from: shift(today, -1), to: shift(today, -1) };
    case "week": return { from: shift(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 1) % 7)), to: today };
    case "month": return { from: first, to: today };
    case "last_month": { const end = shift(first, -1); return { from: `${end.slice(0, 7)}-01`, to: end }; }
    case "custom": return { from, to };
    default: return { from: "", to: "" };
  }
}
export function rangeQuery(r: Range) {
  const d = rangeDays(r);
  return new URLSearchParams({ ...(d.from ? { from: d.from } : {}), ...(d.to ? { to: d.to } : {}) }).toString();
}
export function rangeText(r: Range) {
  const { from, to } = rangeDays(r);
  const f = (d: string) => fmt({ day: "numeric", month: "long", year: "numeric" }).format(new Date(`${d}T12:00:00+03:00`));
  if (!from && !to) return L("من البداية لحد الآن", "From the beginning until now");
  if (from && from === to) return f(from);
  if (!to) return L(`من ${f(from)} لحد الآن`, `From ${f(from)} until now`);
  if (!from) return L(`لحد ${f(to)}`, `Until ${f(to)}`);
  return L(`من ${f(from)} إلى ${f(to)}`, `${f(from)} to ${f(to)}`);
}

export function RangeBar({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  // Moving one end past the other brings the other along, so the range always makes sense.
  const setDay = (k: "from" | "to", v: string) => {
    const n = { ...value, [k]: v };
    if (n.from && n.to && n.from > n.to) { if (k === "from") n.to = v; else n.from = v; }
    onChange(n);
  };
  const pickPreset = (preset: Preset) => onChange(preset === "custom" && value.preset !== "custom" ? { preset, ...rangeDays(value) } : { ...value, preset });
  return (
    <div className="range-bar">
      <div className="chips" role="group" aria-label={L("الفترة", "Period")}>
        {PRESETS.map(([k, ar, en]) => <button key={k} type="button" className={`chip ${value.preset === k ? "on" : ""}`} aria-pressed={value.preset === k} onClick={() => pickPreset(k)}>{L(ar, en)}</button>)}
      </div>
      {value.preset === "custom" && (
        <div className="range-days">
          <label>{L("من يوم", "From")}<input className="input ltr" type="date" value={value.from} onChange={(e) => setDay("from", e.target.value)} /></label>
          <label>{L("إلى يوم (فارغ = لحد الآن)", "To (empty = until now)")}<input className="input ltr" type="date" value={value.to} onChange={(e) => setDay("to", e.target.value)} /></label>
        </div>
      )}
    </div>
  );
}
