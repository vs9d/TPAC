import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Gift, ShoppingBag, Sparkles, Ticket } from "lucide-react";
import { isLocale } from "@/lib/i18n/config";
import { getSession } from "@/lib/auth";
import { getClubSettings } from "@/lib/club";
import { TierBadge } from "@/components/club/tier-badge";
import { formatIQD } from "@/lib/format";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const ar = locale === "ar";
  return { title: ar ? "نادي TPAC" : "TPAC Club", description: ar ? "اجمع نقاط من كل طلب، حوّلها لخصم، وارتقِ للمستوى الذهبي وخذ توصيل مجاني كل شهر." : "Earn points on every order, turn them into discounts, reach Gold for free delivery every month.", alternates: { canonical: `/${locale}/club` } };
}

export default async function ClubPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ar = locale === "ar";
  const [s, session] = await Promise.all([getClubSettings(), getSession()]);
  if (!s.enabled) notFound();
  const money = (n: number) => formatIQD(n, locale);
  const back = Math.round((s.points_per_1000 * s.point_value) / 10); // % back at the base tier
  const steps = [
    [ShoppingBag, ar ? "اطلب" : "Order", ar ? `كل ١٬٠٠٠ د.ع = ${s.points_per_1000} نقطة، تنضاف لمن يتسلم طلبك.` : `Every 1,000 IQD = ${s.points_per_1000} point, added when your order is delivered.`],
    [Ticket, ar ? "حوّل" : "Redeem", ar ? `كل نقطة تساوي ${money(s.point_value)} — حوّلها لكوبون خصم بضغطة.` : `Each point is worth ${money(s.point_value)} — turn them into a discount code in one tap.`],
    [Sparkles, ar ? "ارتقِ" : "Level up", ar ? "كل ما تشتري أكثر بالسنة يرتفع مستواك وتكسب نقاط أكثر." : "Spend more in a year, climb a tier, earn more per order."],
    [Gift, ar ? "هدية الانضمام" : "Welcome gift", ar ? `${s.welcome_bonus} نقطة هدية أول ما تفتح صفحة النادي بحسابك.` : `${s.welcome_bonus} points as soon as you open the club in your account.`],
  ] as const;
  return (
    <div className="container-x space-y-10 py-10 md:py-14">
      <section className="overflow-hidden rounded-[2rem] bg-ink p-6 text-paper md:p-12">
        <p className="eyebrow text-amber">TPAC Club</p>
        <h1 className="display mt-2 text-4xl md:text-6xl">{ar ? "كل طلب يرجعلك" : "Every order pays you back"}</h1>
        <p className="mt-4 max-w-xl text-lg text-paper/75">{ar ? `اجمع نقاط من كل قطعة (~${back}٪ ترجعلك)، حوّلها لخصم، ووصل للذهبي وخذ توصيل مجاني كل شهر.` : `Earn points on every piece (~${back}% back), turn them into discounts, reach Gold for free delivery every month.`}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {session ? <Link href={`/${locale}/account/club`} className="btn btn-brand h-12">{ar ? "شوف نقاطك" : "See your points"}</Link> : (
            <>
              <Link href={`/${locale}/account/register?next=/${locale}/account/club`} className="btn btn-brand h-12">{ar ? "انضم مجاناً" : "Join free"}</Link>
              <Link href={`/${locale}/account/login?next=/${locale}/account/club`} className="btn btn-outline h-12 border-paper/40 text-paper hover:bg-paper hover:text-ink">{ar ? "عندي حساب" : "I have an account"}</Link>
            </>
          )}
        </div>
      </section>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([Icon, t, d]) => (
          <div key={t} className="rounded-[1.5rem] border border-line bg-paper p-5">
            <Icon className="size-7 text-pine" aria-hidden="true" />
            <p className="mt-3 font-bold">{t}</p>
            <p className="mt-1 text-sm text-mute">{d}</p>
          </div>
        ))}
      </section>
      <section className="space-y-4">
        <h2 className="display text-2xl md:text-3xl">{ar ? "المستويات" : "Tiers"}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {s.tiers.map((t) => (
            <div key={t.key} className="rounded-[1.5rem] border border-line bg-paper p-5">
              <TierBadge tier={t} locale={locale} />
              <ul className="mt-4 space-y-2 text-sm">
                <li>{t.min_spend ? (ar ? `من ${money(t.min_spend)} مشتريات خلال سنة` : `From ${money(t.min_spend)} spent in a year`) : (ar ? "من أول ما تسجّل" : "From the moment you sign up")}</li>
                <li><b>{ar ? `×${t.multiplier} نقاط` : `×${t.multiplier} points`}</b> — {ar ? `${s.points_per_1000 * t.multiplier} نقطة لكل ١٬٠٠٠ د.ع` : `${s.points_per_1000 * t.multiplier} per 1,000 IQD`}</li>
                {t.free_delivery_monthly && <li>🚚 {ar ? "كوبون توصيل مجاني كل شهر" : "A free-delivery code every month"}</li>}
              </ul>
            </div>
          ))}
        </div>
        <p className="text-xs text-mute">{ar ? "النقاط تنضاف بعد تسليم الطلب، وتنشال إذا انلغى. المستوى يتحسب من مشترياتك المسلّمة خلال آخر ١٢ شهر." : "Points are added after delivery and removed if an order is cancelled. Your tier counts delivered orders in the last 12 months."}</p>
      </section>
    </div>
  );
}
