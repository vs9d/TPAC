"use client";
import { useState } from "react";
import { AlertTriangle, Check, Copy, ClipboardList } from "lucide-react";
import { BARQ_FIELDS, type BarqAreaMatch, type BarqKey } from "@/lib/barq";
import { cn } from "@/lib/format";

/** Al-Barq receipt: every field in the order of their "إضافة طلب" form, each with a copy button. */
export function BarqCard({ row, area, locale }: { row: Record<BarqKey, string>; area: BarqAreaMatch; locale: "ar" | "en" }) {
  const ar = locale === "ar";
  const [done, setDone] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(key);
      setTimeout(() => setDone((d) => (d === key ? null : d)), 1500);
    } catch { /* clipboard blocked: the text stays selectable */ }
  };
  const all = BARQ_FIELDS.map((f) => `${f.ar}: ${row[f.key]}`).join("\n");
  return (
    <div className="space-y-2" data-barq-card>
      {BARQ_FIELDS.map((f) => {
        const v = row[f.key];
        return (
          <div key={f.key} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-mute">{ar ? f.ar : f.en}{f.required && <span className="text-danger"> *</span>}</p>
              <p className={cn("select-all break-words text-sm font-semibold", !v && "text-mute")} dir={f.key === "phone" || f.key === "total" || f.key === "quantity" ? "ltr" : "auto"}>{v || "—"}</p>
            </div>
            {v && (
              <button type="button" onClick={() => void copy(f.key, v)} aria-label={`${ar ? "نسخ" : "Copy"} ${ar ? f.ar : f.en}`} data-barq-copy={f.key}
                className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-full border transition-colors", done === f.key ? "border-pine bg-pine text-white" : "border-line hover:border-ink")}>
                {done === f.key ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            )}
            {f.key === "area" && !area.matched && v && (
              <div className="basis-full rounded-lg bg-amber-50 p-2 text-[11px] text-amber-900" data-barq-area-warning>
                <p className="flex items-center gap-1 font-semibold"><AlertTriangle className="size-3.5" /> {ar ? "هالمنطقة مو بقائمة البرق، اختار الأقرب:" : "Not in Al-Barq's list — pick the closest:"}</p>
                {area.suggestions.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {area.suggestions.map((s) => (
                      <button key={s} type="button" onClick={() => void copy(`area:${s}`, s)} className={cn("rounded-full border px-2.5 py-1 font-semibold", done === `area:${s}` ? "border-pine bg-pine text-white" : "border-amber-300 bg-white")}>{s}</button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      <button type="button" onClick={() => void copy("all", all)} className="btn btn-outline btn-sm w-full">
        {done === "all" ? <Check className="size-4" /> : <ClipboardList className="size-4" />} {ar ? "نسخ الكل كنص" : "Copy all as text"}
      </button>
      <p className="text-[11px] text-mute">{ar ? "«ملاحظات الطلب» بالبرق قائمة، اختار الأقرب. السعر هو المبلغ اللي يستلمه المندوب (صفر إذا مدفوع)." : "Al-Barq's “notes” is a list — pick the closest. The price is what the courier collects (0 if paid online)."}</p>
    </div>
  );
}
