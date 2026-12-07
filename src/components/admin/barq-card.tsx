"use client";
import { useState } from "react";
import { Check, Copy, ClipboardList } from "lucide-react";
import { BARQ_FIELDS, type BarqKey } from "@/lib/barq";
import { cn } from "@/lib/format";

/** Al-Barq receipt: every field in the order of their "إضافة طلب" form, each with a copy button. */
export function BarqCard({ row, locale }: { row: Record<BarqKey, string>; locale: "ar" | "en" }) {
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
          <div key={f.key} className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2">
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
