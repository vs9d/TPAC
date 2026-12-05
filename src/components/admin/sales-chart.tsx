"use client";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useI18n } from "@/components/i18n-provider";
import { formatIQD, cn } from "@/lib/format";

export interface SalesBucket { key: string; label: string; title: string; total: number; orders: number }

/** 1·2·5 × 10ⁿ just above the top value, so grid lines land on round numbers. */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/**
 * Sales per day / week / month: one hue, rounded bar tops, a resting tooltip on the best bucket.
 * Hover, tap or keyboard-focus any bar to read it.
 */
export function SalesChart({ data }: { data: SalesBucket[] }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const reduce = useReducedMotion();
  const best = data.reduce((b, d, i) => (d.total > (data[b]?.total ?? 0) ? i : b), 0);
  const [active, setActive] = useState<number | null>(null);
  if (!data.length || data.every((d) => d.total === 0)) {
    return <p className="py-14 text-center text-sm text-mute">{ar ? "لا توجد مبيعات في هذه الفترة" : "No sales in this period"}</p>;
  }
  const top = niceMax(Math.max(...data.map((d) => d.total)));
  const ticks = [1, 2 / 3, 1 / 3, 0].map((f) => top * f);
  const compact = new Intl.NumberFormat(ar ? "ar-IQ" : "en-US", { notation: "compact", maximumFractionDigits: 1 });
  const nf = new Intl.NumberFormat(ar ? "ar-IQ" : "en-US");
  const shown = active ?? best;
  const cur = data[shown]!;
  const x = ((shown + 0.5) / data.length) * 100;
  const every = data.length <= 12 ? 1 : Math.ceil(data.length / 6);

  return (
    <div className="select-none pt-16">
      <div className="flex gap-2" dir="ltr">
        {/* y axis */}
        <div className="relative h-56 w-11 shrink-0 text-[10px] text-mute md:h-64" aria-hidden>
          {ticks.map((v, i) => (
            <span key={i} className="absolute end-0 -translate-y-1/2 tabular-nums" style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}>{compact.format(v)}</span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {/* grid */}
          <div className="pointer-events-none absolute inset-0 h-56 md:h-64" aria-hidden>
            {ticks.map((_, i) => (
              <div key={i} className={cn("absolute inset-x-0 border-t", i === ticks.length - 1 ? "border-line" : "border-dashed border-line/80")} style={{ top: `${(i / (ticks.length - 1)) * 100}%` }} />
            ))}
          </div>
          {/* bars */}
          <div className="relative flex h-56 items-end md:h-64" onMouseLeave={() => setActive(null)}>
            {/* tooltip */}
          <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full transition-[left,top] duration-300 ease-out"
            style={{ left: `clamp(4.5rem, ${x}%, calc(100% - 4.5rem))`, top: `calc(${(1 - cur.total / top) * 100}% - 10px)` }} aria-hidden>
            <div className="whitespace-nowrap rounded-2xl border border-line/70 bg-paper px-3 py-2 text-center shadow-[0_12px_28px_-12px_rgba(12,18,16,.35)]" dir={ar ? "rtl" : "ltr"}>
              <p className="flex items-center justify-center gap-1.5 text-sm font-bold tabular-nums"><span className="size-2 rounded-full bg-pine" />{formatIQD(cur.total, locale)}</p>
              <p className="mt-0.5 text-[11px] text-mute">{cur.title} · {nf.format(cur.orders)} {ar ? "طلب" : cur.orders === 1 ? "order" : "orders"}</p>
            </div>
          </div>
            {data.map((d, i) => {
              const h = d.total ? Math.max(2, (d.total / top) * 100) : 0;
              const on = i === shown;
              return (
                <button key={d.key} type="button" className="group relative flex h-full min-w-0 flex-1 items-end justify-center px-[1px] outline-none sm:px-[2px]"
                  onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}
                  aria-label={`${d.title}: ${formatIQD(d.total, locale)}، ${nf.format(d.orders)} ${ar ? "طلب" : "orders"}`}>
                  <motion.span
                    className={cn("block w-full max-w-9 rounded-t-[6px] transition-colors duration-200 group-focus-visible:ring-2 group-focus-visible:ring-ink/40", on ? "bg-ink" : "bg-pine/85 group-hover:bg-pine")}
                    style={{ height: `${h}%`, transformOrigin: "bottom" }}
                    initial={{ scaleY: reduce ? 1 : 0 }} animate={{ scaleY: 1 }}
                    transition={{ duration: reduce ? 0 : 0.7, ease: [0.16, 1, 0.3, 1], delay: reduce ? 0 : 0.1 + i * Math.min(0.03, 0.6 / data.length) }}
                  />
                </button>
              );
            })}
          </div>
          {/* x axis */}
          <div className="mt-2 flex text-[10px] text-mute md:text-[11px]" aria-hidden>
            {data.map((d, i) => (
              <span key={d.key} className={cn("min-w-0 flex-1 truncate text-center", i === shown && "font-bold text-ink")}>
                {i % every === 0 || i === shown ? d.label : ""}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
