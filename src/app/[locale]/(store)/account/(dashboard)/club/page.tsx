import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { requireUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClubMember, getClubSettings } from "@/lib/club";
import { ClubRedeem, ClubFreeDelivery, CopyCode } from "@/components/club/redeem";
import { TierBadge } from "@/components/club/tier-badge";
import { formatDate, formatIQD } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

const KIND: Record<string, [string, string]> = { earn: ["من طلب", "Order"], reverse: ["طلب ملغي", "Order cancelled"], redeem: ["كوبون", "Coupon"], bonus: ["هدية", "Bonus"], adjust: ["تعديل", "Adjustment"] };

export default async function AccountClub({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ar = locale === "ar";
  const session = await requireUser(locale, `/${locale}/account/club`);
  const s = await getClubSettings();
  if (!s.enabled) return <p className="rounded-[1.5rem] bg-bone p-8 text-center text-mute">{ar ? "نادي TPAC متوقف حالياً." : "TPAC Club is paused."}</p>;
  // welcome bonus, once per account
  if (s.welcome_bonus > 0) await createAdminClient().rpc("club_welcome", { p_user: session.userId }).then(() => undefined, () => undefined);
  const m = await getClubMember(session.userId, s);
  const money = (n: number) => formatIQD(n, locale);
  const name = (t: { name_ar: string; name_en: string }) => (ar ? t.name_ar : t.name_en);
  const progress = m.next ? Math.min(100, Math.round((m.spend12m / m.next.min_spend) * 100)) : 100;
  const active = m.coupons.filter((c) => !c.used && !c.expired);
  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-[1.75rem] bg-ink p-6 text-paper md:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow text-amber">{ar ? "نادي TPAC" : "TPAC Club"}</p>
            <p className="display mt-2 text-5xl tabular-nums md:text-6xl">{m.balance.toLocaleString(ar ? "ar-IQ" : "en-US")}</p>
            <p className="text-paper/70">{ar ? `نقطة · تساوي ${money(Math.max(0, m.balance) * s.point_value)}` : `points · worth ${money(Math.max(0, m.balance) * s.point_value)}`}</p>
            {m.pending > 0 && <p className="mt-2 text-sm text-paper/70">{ar ? `+${m.pending} نقطة جاية لمن تتسلم طلباتك` : `+${m.pending} points on the way when your orders are delivered`}</p>}
          </div>
          <TierBadge tier={m.tier} locale={locale} />
        </div>
        <div className="mt-6">
          <div className="h-2.5 overflow-hidden rounded-full bg-paper/15" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={ar ? "التقدم للمستوى الجاي" : "Progress to the next tier"}>
            <div className="h-full rounded-full bg-amber" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-2 text-sm text-paper/80">
            {m.next ? (ar ? `باقيلك ${money(m.toNext)} مشتريات وتصير ${name(m.next)} — نقاطك ×${m.next.multiplier}${m.next.free_delivery_monthly ? " وتوصيل مجاني كل شهر" : ""}` : `${money(m.toNext)} more and you're ${name(m.next)} — ×${m.next.multiplier} points${m.next.free_delivery_monthly ? " and free delivery every month" : ""}`)
              : (ar ? "وصلت لأعلى مستوى 👑" : "You're at the top tier 👑")}
          </p>
        </div>
      </section>

      <section className="space-y-3 rounded-[1.5rem] border border-line bg-paper p-5">
        <h2 className="text-lg font-bold">{ar ? "حوّل نقاطك لكوبون خصم" : "Turn points into a discount code"}</h2>
        <ClubRedeem options={s.redeem_options} pointValue={s.point_value} balance={m.balance} days={s.coupon_days} />
        {m.tier.free_delivery_monthly && <ClubFreeDelivery claimed={m.freeDeliveryThisMonth} />}
      </section>

      {active.length > 0 && (
        <section className="space-y-3 rounded-[1.5rem] border border-line bg-paper p-5">
          <h2 className="text-lg font-bold">{ar ? "كوبوناتك" : "Your codes"}</h2>
          <ul className="space-y-2">
            {active.map((c) => (
              <li key={c.code} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-bone p-3">
                <div>
                  <p className="font-bold">{c.type === "free_shipping" ? (ar ? "توصيل مجاني" : "Free delivery") : money(c.value)}</p>
                  {c.ends_at && <p className="text-xs text-mute">{ar ? "صالح لغاية" : "Valid until"} {formatDate(c.ends_at, locale)}</p>}
                </div>
                <CopyCode code={c.code} />
              </li>
            ))}
          </ul>
          <p className="text-xs text-mute">{ar ? "اكتب الكود بخانة «كود الخصم» بصفحة إتمام الطلب. كل كود يستعمل مرة وحدة." : "Enter the code in “Discount code” at checkout. Each code works once."}</p>
        </section>
      )}

      <section className="grid gap-3 md:grid-cols-3">
        {s.tiers.map((t) => (
          <div key={t.key} className={`rounded-[1.5rem] border p-4 ${t.key === m.tier.key ? "border-pine bg-pine-soft/30" : "border-line bg-paper"}`}>
            <TierBadge tier={t} locale={locale} small />
            <ul className="mt-3 space-y-1 text-sm text-ink/80">
              <li>{t.min_spend ? (ar ? `من ${money(t.min_spend)} مشتريات بالسنة` : `From ${money(t.min_spend)} a year`) : (ar ? "أول ما تسجّل" : "As soon as you sign up")}</li>
              <li>{ar ? `${s.points_per_1000 * t.multiplier} نقطة لكل ١٬٠٠٠ د.ع` : `${s.points_per_1000 * t.multiplier} points per 1,000 IQD`}</li>
              {t.free_delivery_monthly && <li>{ar ? "🚚 توصيل مجاني كل شهر" : "🚚 Free delivery every month"}</li>}
            </ul>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">{ar ? "سجل النقاط" : "Points history"}</h2>
        {m.ledger.length === 0 ? <p className="rounded-2xl bg-bone p-5 text-sm text-mute">{ar ? "اطلب أول قطعة وتبدي تجمع نقاط من أول ما يتسلم طلبك." : "Order your first piece — points arrive when it's delivered."}</p> : (
          <ul className="divide-y divide-line rounded-[1.5rem] border border-line bg-paper">
            {m.ledger.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold">{(KIND[r.kind] ?? [r.kind, r.kind])[ar ? 0 : 1]}</span>
                  {r.order_number && <span className="text-mute"> · <Link href={`/${locale}/account/orders`} className="underline" dir="ltr">{r.order_number}</Link></span>}
                  {r.note === "welcome" ? <span className="text-mute"> · {ar ? "هدية الانضمام 🎉" : "Welcome gift 🎉"}</span> : r.kind === "adjust" && r.note ? <span className="text-mute"> · {r.note}</span> : null}
                  <span className="block text-xs text-mute">{formatDate(r.created_at, locale)}</span>
                </span>
                <b className={`tabular-nums ${r.points > 0 ? "text-pine" : "text-mute"}`} dir="ltr">{r.points > 0 ? "+" : ""}{r.points}</b>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
