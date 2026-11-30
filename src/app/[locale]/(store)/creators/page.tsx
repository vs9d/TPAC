import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Brush, Coins, Rocket, Sparkles, Truck, Trophy } from "lucide-react";
import { isLocale } from "@/lib/i18n/config";
import { topCreators } from "@/lib/data/creators";
import { getMyCreator, getCreatorSettings, creatorBasePrice } from "@/lib/creators";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/env";
import { CreatorCardView } from "@/components/creators/creator-card";
import { formatIQD } from "@/lib/format";

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const ar = locale === "ar";
  return {
    title: "TPAC Creators",
    description: ar ? "افتح متجرك الخاص داخل TPAC: ارفع تصاميمك على الهوديات والتيشيرتات، حدّد سعرك، واربح من كل قطعة — وإحنا نطبع ونوصّل." : "Open your own store inside TPAC: put your designs on hoodies and tees, set your price, earn from every piece — we print and deliver.",
    alternates: { canonical: `/${locale}/creators`, languages: { ar: "/ar/creators", en: "/en/creators" } },
  };
}

export default async function CreatorsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ar = locale === "ar";
  const [top, me, s, { data: open }] = await Promise.all([topCreators("all", 8), getMyCreator().catch(() => null), getCreatorSettings(),
    isSupabaseConfigured() ? createAdminClient().from("product_types").select("code, name_ar, name_en, default_price, creator_base_price").eq("is_active", true).eq("creator_enabled", true).order("sort_order") : Promise.resolve({ data: [] })]);
  // the example uses the real price for creators (a hoodie if it's open to creators)
  const ex = ((open ?? []) as { code: string; name_ar: string; name_en: string; default_price: number; creator_base_price: number | null }[]).sort((a, b) => Number(b.code === "hoodie") - Number(a.code === "hoodie"))[0];
  const exBase = ex ? creatorBasePrice(ex) : 25000;
  const exName = ex ? (ar ? ex.name_ar : ex.name_en) : ar ? "الهودي" : "hoodie";
  const money = (n: number) => formatIQD(n, locale);
  const earn = s.commission_mode === "percent" ? (ar ? `${s.commission_value}٪ من اللي تضيفه على سعر القطعة` : `${s.commission_value}% of what you add on top of the garment price`) : (ar ? `${money(s.commission_value)} عن كل قطعة` : `${money(s.commission_value)} per piece`);
  const goalsText = (s.goals ?? []).length ? (ar ? ` وإذا وصلت لأهداف الشهر (${s.goals.map((g) => `${g.pieces} قطعة`).join("، ")}) تاخذ مكافأة فوق نسبتك على المبيعات اللي بعدها.` : ` Reach the monthly goals (${s.goals.map((g) => `${g.pieces} pieces`).join(", ")}) and later sales earn a bonus on top.`) : "";
  const faq: [string, string][] = ar ? [
    ["التسجيل يكلّف شي؟", "لا، التسجيل مجاني وما تدفع أي شي. إحنا نطبع ونجهّز ونوصّل ونخدم الزبون، وإنت تربح من كل قطعة تنباع."],
    ["شكد أربح؟", `تحدد إنت شكد تضيف على سعر القطعة الأساسي، وربحك ${earn}. تشوف صافي ربحك قبل لا تنشر.${goalsText}`],
    ["شلون أسحب أرباحي؟", `الربح يصير قابل للسحب بعد ما يتسلم الزبون طلبه بـ ${s.hold_days} أيام. من «المحفظة» تطلب سحب لمن يوصل رصيدك ${money(s.min_withdrawal)} أو أكثر، على ${s.payout_methods.join(" أو ")}. الإدارة تراجع الطلب وتحوّلك، ويوصلك إشعار.`],
    ["منو يملك التصميم؟", "التصميم يبقى ملكك. لمن تنشره بـ TPAC تسمحلنا نطبعه ونبيعه ونعرضه بالموقع طول ما هو منشور. إذا تريد توقف بيعه تواصل ويانا ونخفيه. ارفع بس تصاميم من شغلك، بدون شعارات ماركات أو صور أشخاص بدون إذنهم."],
    ["شكد تاخذ المراجعة؟", s.review_required ? "نراجع كل تصميم قبل النشر بأقرب وقت، ويوصلك إشعار بالقبول أو بالملاحظات إذا يحتاج تعديل. المبدعين الموثوقين تصاميمهم تنشر مباشرة بدون انتظار." : "التصاميم تنشر مباشرة بعد ما تدوس «نشر»، والإدارة تتابعها."],
    ["أكدر أسوي تصميم ويا مبدع ثاني؟", "إي. من صفحة التصميم تدعو شريك باسم مستخدمه وتحدد حصته من الأرباح، والربح يتقسم بينكم تلقائياً بكل بيعة."],
    ["شلون أعرف أي منشور جابلي مبيعات؟", "من «روابطي» تسوّي رابط خاص لكل منشور أو ستوري، وتشوف شكد زيارة وطلب جاب. و«صورة ستوري» تجهّزلك ستوري للتصميم ويا رابطه وQR بضغطة."],
  ] : [
    ["Does joining cost anything?", "No — it's free. We print, pack, deliver and look after the customer; you earn from every piece sold."],
    ["How much do I earn?", `You set how much to add on top of the base price, and you earn ${earn}. You see your net per piece before publishing.${goalsText}`],
    ["How do I get paid?", `Earnings become withdrawable ${s.hold_days} days after the customer receives the order. From “Wallet”, request a payout once you have ${money(s.min_withdrawal)} or more, to ${s.payout_methods.join(" or ")}. Staff review and send it, and you're notified.`],
    ["Who owns the design?", "You do. By publishing on TPAC you let us print, sell and show it while it's listed. To stop selling it, contact us and we'll hide it. Upload only your own work — no brand logos or people's photos without consent."],
    ["How long does review take?", s.review_required ? "We review every design as soon as we can and notify you — approved, or what to change. Trusted creators' designs go live right away." : "Designs go live as soon as you publish; staff keep an eye on them."],
    ["Can I make a design with another creator?", "Yes. From the design page, invite a partner by username with a share of its earnings; each sale is split automatically."],
    ["How do I know which post brought sales?", "In “My links”, make a link for each post or story and see its visits and orders. “Story image” makes a ready story with its own link and QR in one tap."],
  ];
  const steps = ar
    ? [[Brush, "ارفع تصميمك", "PNG بخلفية شفافة، على الهودي أو التيشيرت أو السويتشيرت."], [Coins, "حدّد سعرك", "سعر القطعة من TPAC + اللي تضيفه أنت. تشوف ربحك قبل النشر."], [Truck, "إحنا نكمّل", "نطبع ونجهّز ونوصّل ونخدم الزبون."], [Rocket, "اربح", "ربحك من كل قطعة تكتمل، وتسحبه لزين كاش أو حساب بنكي."]]
    : [[Brush, "Upload your design", "Transparent PNG, on hoodies, tees or sweatshirts."], [Coins, "Set your price", "TPAC's garment price + your markup. See your earning before you publish."], [Truck, "We do the rest", "Printing, packing, delivery and customer care."], [Rocket, "Earn", "From every completed piece — withdraw to ZainCash or a bank account."]];
  return (
    <div>
      <section className="bg-ink text-paper">
        <div className="container-x py-16 md:py-24">
          <p className="eyebrow mb-4 text-amber">TPAC Creators</p>
          <h1 className="display max-w-4xl text-5xl md:text-7xl">{ar ? "متجرك الخاص، داخل TPAC." : "Your own store, inside TPAC."}</h1>
          <p className="mt-5 max-w-2xl text-lg text-paper/70">{ar ? "إذا تصمّم، مكانك هنا. ارفع تصاميمك، خلّي الناس تلبسها بكل العراق، واربح من كل قطعة — بدون مخزون، بدون طباعة، بدون توصيل. إنت أبدع، وإحنا نتكفل بالباقي." : "If you design, this is your place. Publish your work, let people across Iraq wear it, and earn from every piece — no stock, no printing, no delivery. You create; we handle the rest."}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            {me ? (
              <Link href={`/${locale}/creator-studio`} className="btn btn-accent h-12"><Sparkles className="size-5" /> {ar ? "لوحة المبدع" : "Creator dashboard"}</Link>
            ) : (
              <Link href={`/${locale}/creators/join`} className="btn btn-accent h-12"><Sparkles className="size-5" /> {ar ? "انضم كمبدع" : "Join as a creator"}</Link>
            )}
            <Link href={`/${locale}/creators/top`} className="btn btn-outline h-12 border-paper/40 text-paper hover:bg-paper hover:text-ink"><Trophy className="size-5" /> {ar ? "أفضل المبدعين" : "Top creators"}</Link>
            <Link href={`/${locale}/creators/designs`} className="btn btn-outline h-12 border-paper/40 text-paper hover:bg-paper hover:text-ink"><Sparkles className="size-5" /> {ar ? "تصاميم المبدعين" : "Creator designs"}</Link>
          </div>
          <ol className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(([Icon, h, b], i) => {
              const I = Icon as typeof Brush;
              return (
                <li key={String(h)} className="border-t border-paper/20 pt-5">
                  <I className="size-7 text-amber" aria-hidden="true" />
                  <p className="mt-3 font-bold">0{i + 1} — {String(h)}</p>
                  <p className="mt-1 text-sm text-paper/70">{String(b)}</p>
                </li>
              );
            })}
          </ol>
          <p className="mt-10 text-sm text-paper/60">{ar ? `مثال: سعر ${exName} من TPAC ${formatIQD(exBase, locale)} وأنت تضيف ${formatIQD(5000, locale)} ← الزبون يدفع ${formatIQD(exBase + 5000, locale)}، وربحك ${s.commission_mode === "percent" ? `${s.commission_value}% من الإضافة (${formatIQD(Math.round(5000 * s.commission_value / 100), locale)})` : `${formatIQD(s.commission_value, locale)} لكل قطعة`}.` : `Example: TPAC's ${exName} ${formatIQD(exBase, locale)} + your ${formatIQD(5000, locale)} → the customer pays ${formatIQD(exBase + 5000, locale)}; you earn ${s.commission_mode === "percent" ? `${s.commission_value}% of your markup (${formatIQD(Math.round(5000 * s.commission_value / 100), locale)})` : `${formatIQD(s.commission_value, locale)} per piece`}.`}</p>
        </div>
      </section>
      <section className="container-x py-14 md:py-20">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <h2 className="display text-3xl md:text-4xl">{ar ? "مبدعين TPAC" : "TPAC creators"}</h2>
            <p className="mt-1 text-mute">{ar ? "كل قطعة تشتريها منهم تدعم مبدع عراقي يكمل ويصمّم أكثر 💚" : "Every piece you buy from them backs a local creator 💚"}</p>
          </div>
          <Link href={`/${locale}/creators/top`} className="text-sm font-semibold underline">{ar ? "الكل" : "All"}</Link>
        </div>
        {top.length === 0 ? (
          <p className="rounded-[1.5rem] bg-bone p-8 text-center text-mute">{ar ? "أول المبدعين بالطريق — كون منهم." : "The first creators are on their way — be one of them."}</p>
        ) : (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {top.map((c) => <CreatorCardView key={c.user_id} c={c} locale={locale} stat={ar ? `${c.designs} تصميم` : `${c.designs} designs`} />)}
          </div>
        )}
      </section>
      <section className="container-x pb-16" aria-labelledby="creators-faq">
        <h2 id="creators-faq" className="display mb-5 text-3xl md:text-4xl">{ar ? "أسئلة شائعة" : "Questions"}</h2>
        <div className="divide-y divide-line rounded-[1.5rem] border border-line bg-paper">
          {faq.map(([q, a]) => (
            <details key={q} className="group p-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-bold">{q}<span className="text-xl text-mute transition group-open:rotate-45" aria-hidden="true">+</span></summary>
              <p className="mt-2 whitespace-pre-line leading-relaxed text-ink/80">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
