import { useState } from "react";
import { num } from "./i18n";

type Series = { key: string; label: string; color: string };

/** Grouped/single bar chart with hover values. Data order is chronological; RTL flips visually via CSS direction. */
export function BarChart({ data, x, series, height = 200, format = num }: { data: any[]; x: string; series: Series[]; height?: number; format?: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, P = { t: 14, r: 8, b: 26, l: 44 };
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)));
  const nice = niceMax(max);
  const bw = (W - P.l - P.r) / Math.max(1, data.length);
  const inner = Math.min(28, (bw * 0.7) / series.length);
  const y = (v: number) => P.t + (H - P.t - P.b) * (1 - v / nice);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * nice);
  const step = Math.ceil(data.length / 8);
  return (
    <div style={{ position: "relative", direction: "ltr" }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => <g key={t}><line className="grid" x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} /><text x={P.l - 6} y={y(t) + 3} textAnchor="end">{short(t)}</text></g>)}
        {data.map((d, i) => {
          const cx = P.l + bw * i + bw / 2;
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect x={P.l + bw * i} y={P.t} width={bw} height={H - P.t - P.b} fill={hover === i ? "rgba(18,181,203,.06)" : "transparent"} />
              {series.map((s, j) => {
                const v = Number(d[s.key]) || 0;
                const bx = cx - (inner * series.length) / 2 + j * inner;
                return <rect key={s.key} x={bx + 1} y={y(v)} width={inner - 2} height={Math.max(0, H - P.b - y(v))} rx={4} fill={s.color} />;
              })}
              {i % step === 0 && <text x={cx} y={H - 8} textAnchor="middle">{String(d[x]).slice(5)}</text>}
            </g>
          );
        })}
      </svg>
      {hover !== null && data[hover] && (
        <div className="card" style={{ position: "absolute", top: 0, left: `${((hover + 0.5) / data.length) * 100}%`, transform: "translateX(-50%)", padding: "8px 12px", pointerEvents: "none", boxShadow: "var(--sh-2)", fontSize: 12, whiteSpace: "nowrap" }}>
          <div className="bold">{data[hover][x]}</div>
          {series.map((s) => <div key={s.key}><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: s.color, marginInlineEnd: 6 }} />{s.label}: {format(Number(data[hover][s.key]) || 0)}</div>)}
        </div>
      )}
      <div className="legend" style={{ marginTop: 6, direction: "inherit" }}>{series.map((s) => <span key={s.key}><i style={{ background: s.color }} />{s.label}</span>)}</div>
    </div>
  );
}

export function Sparkline({ values, color = "var(--aqua-500)", height = 44 }: { values: number[]; color?: string; height?: number }) {
  const W = 200, H = height;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [values.length === 1 ? W / 2 : (i / (values.length - 1)) * W, H - 4 - (v / max) * (H - 8)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return <svg className="chart" viewBox={`0 0 ${W} ${H}`} style={{ direction: "ltr" }} preserveAspectRatio="none">
    {values.length > 0 && <><path d={`${d} L${W},${H} L0,${H} Z`} fill={color} opacity={0.12} /><path d={d} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" /></>}
  </svg>;
}

export function Ring({ value, size = 84, color = "var(--aqua-500)", label }: { value: number; size?: number; color?: string; label?: string }) {
  const r = size / 2 - 7, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value));
  return <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
    <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ink-100)" strokeWidth={7} />
    <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={7} strokeLinecap="round" strokeDasharray={`${(c * v) / 100} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" style={{ fontSize: 17, fontWeight: 650, fill: "var(--text)" }}>{label ?? `${Math.round(v)}%`}</text>
  </svg>;
}

function niceMax(v: number) { const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
function short(n: number) { return n >= 1e6 ? `${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(Math.round(n)); }
