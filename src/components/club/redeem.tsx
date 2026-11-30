"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Truck } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { toast } from "@/components/ui/toast";
import { claimClubFreeDelivery, redeemClubPoints } from "@/lib/actions/club";
import { formatIQD } from "@/lib/format";

const ERR: Record<string, [string, string]> = {
  insufficient_points: ["نقاطك ما تكفي لهذا الكوبون", "Not enough points for this code"],
  already_claimed: ["أخذت كوبون التوصيل المجاني لهالشهر", "You already have this month's free delivery"],
  not_eligible: ["هذي الميزة للمستوى الذهبي", "This perk is for Gold members"],
  rate_limited: ["محاولات كثيرة — جرّب بعد شوي", "Too many tries — try again shortly"],
};

export function ClubRedeem({ options, pointValue, balance, days }: { options: number[]; pointValue: number; balance: number; days: number }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<number | null>(null);
  const [made, setMade] = useState<{ code: string; value: number } | null>(null);
  const redeem = (p: number) => {
    if (!confirm(ar ? `تحوّل ${p} نقطة لكوبون ${formatIQD(p * pointValue, locale)}؟` : `Turn ${p} points into a ${formatIQD(p * pointValue, locale)} code?`)) return;
    setBusy(p);
    start(async () => {
      const r = await redeemClubPoints(p);
      setBusy(null);
      if (!r.ok) { toast.error((ERR[r.error] ?? ["ما صار — جرّب مرة ثانية", "Didn't work — try again"])[ar ? 0 : 1]); return; }
      setMade({ code: r.code, value: r.value ?? p * pointValue });
      router.refresh();
    });
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        {options.map((p) => {
          const can = balance >= p;
          return (
            <button key={p} type="button" disabled={!can || pending} onClick={() => redeem(p)} className="flex min-h-16 flex-col items-center justify-center rounded-2xl border-2 border-line p-3 text-center transition hover:border-pine disabled:opacity-50">
              <span className="text-lg font-black">{formatIQD(p * pointValue, locale)}</span>
              <span className="text-xs text-mute">{busy === p ? <Loader2 className="inline size-3 animate-spin" /> : null} {p} {ar ? "نقطة" : "points"}{!can ? (ar ? ` · باقيلك ${p - balance}` : ` · ${p - balance} to go`) : ""}</span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-mute">{ar ? `الكوبون صالح ${days} يوم ويستعمل مرة وحدة.` : `Codes are valid for ${days} days and work once.`}</p>
      {made && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-pine bg-pine-soft/40 p-4">
          <p className="font-bold">{ar ? `كوبونك بـ ${formatIQD(made.value, locale)} جاهز 🎉` : `Your ${formatIQD(made.value, locale)} code is ready 🎉`}</p>
          <CopyCode code={made.code} />
        </div>
      )}
    </div>
  );
}

export function ClubFreeDelivery({ claimed }: { claimed: boolean }) {
  const { locale } = useI18n();
  const ar = locale === "ar";
  const router = useRouter();
  const [pending, start] = useTransition();
  const [code, setCode] = useState<string | null>(null);
  if (claimed && !code) return <p className="flex items-center gap-2 rounded-2xl bg-bone p-3 text-sm"><Truck className="size-4 text-pine" aria-hidden /> {ar ? "أخذت كوبون التوصيل المجاني لهالشهر — تلكاه بكوبوناتك." : "This month's free delivery is in your codes."}</p>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber/60 bg-amber/10 p-4">
      <p className="flex items-center gap-2 font-bold"><Truck className="size-5" aria-hidden /> {ar ? "توصيل مجاني لهالشهر 👑" : "Free delivery this month 👑"}</p>
      {code ? <CopyCode code={code} /> : (
        <button type="button" disabled={pending} onClick={() => start(async () => {
          const r = await claimClubFreeDelivery();
          if (!r.ok) { toast.error((ERR[r.error] ?? ["ما صار — جرّب مرة ثانية", "Didn't work — try again"])[ar ? 0 : 1]); return; }
          setCode(r.code);
          router.refresh();
        })} className="btn btn-brand h-11 px-5">{pending ? <Loader2 className="size-4 animate-spin" /> : null} {ar ? "خذ الكوبون" : "Get the code"}</button>
      )}
    </div>
  );
}

export function CopyCode({ code }: { code: string }) {
  const { locale } = useI18n();
  const [done, setDone] = useState(false);
  return (
    <button type="button" onClick={() => { void navigator.clipboard?.writeText(code); setDone(true); setTimeout(() => setDone(false), 1800); }} className="inline-flex h-11 items-center gap-2 rounded-full border border-ink bg-paper px-4 font-mono text-sm font-bold" dir="ltr" aria-label={locale === "ar" ? `انسخ الكود ${code}` : `Copy code ${code}`}>
      {done ? <Check className="size-4 text-pine" aria-hidden /> : <Copy className="size-4" aria-hidden />} {code}
    </button>
  );
}
