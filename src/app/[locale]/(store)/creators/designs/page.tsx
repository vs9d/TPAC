import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Sparkles } from "lucide-react";
import { isLocale } from "@/lib/i18n/config";
import { creatorShowcase, showcaseCreators } from "@/lib/data/creators";
import { CreatorFaces, CreatorProductCard } from "@/components/creators/showcase";

export const revalidate = 120;
const PER_PAGE = 24;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const ar = locale === "ar";
  return {
    title: ar ? "تصاميم المبدعين" : "Creator designs",
    description: ar ? "تصاميم مبدعين TPAC على هوديات وتيشيرتات — كل قطعة تطلبها تدعم المصمم مباشرة." : "Designs by TPAC creators on hoodies and tees — every piece supports its designer.",
    alternates: { canonical: `/${locale}/creators/designs` },
  };
}

/** Every creator design in the store, newest first, with each creator's photo and name. */
export default async function CreatorDesignsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ar = locale === "ar";
  const page = Math.max(1, Math.min(500, Number((await searchParams).page) || 1));
  const [{ items, total }, creators] = await Promise.all([creatorShowcase({ limit: PER_PAGE, offset: (page - 1) * PER_PAGE }), page === 1 ? showcaseCreators(24) : Promise.resolve([])]);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  return (
    <div className="container-x space-y-8 py-10 md:py-14">
      <header className="space-y-3">
        <p className="eyebrow flex items-center gap-2 text-pine"><Sparkles className="size-4" aria-hidden="true" /> TPAC Creators</p>
        <h1 className="display text-3xl md:text-5xl">{ar ? "تصاميم المبدعين" : "Creator designs"}</h1>
        <p className="max-w-2xl text-mute">{ar ? "قطع من تصميم مبدعين عراقيين، نطبعها ونوصلها إحنا. 💚 كل قطعة تطلبها تدعم المصمم مباشرة." : "Pieces designed by Iraqi creators — printed and delivered by TPAC. 💚 Every piece supports its designer."}</p>
      </header>
      {creators.length > 0 && <CreatorFaces creators={creators} locale={locale} />}
      {items.length === 0 ? (
        <div className="rounded-[1.5rem] bg-bone p-8 text-center">
          <p className="text-mute">{ar ? "أول تصاميم المبدعين جاية قريباً." : "The first creator designs are coming soon."}</p>
          <Link href={`/${locale}/creators`} className="btn btn-brand mt-4 h-12">{ar ? "صير مبدع بـ TPAC" : "Become a TPAC creator"}</Link>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {items.map((it) => <li key={it.id}><CreatorProductCard item={it} locale={locale} /></li>)}
        </ul>
      )}
      {pages > 1 && (
        <nav className="flex items-center justify-center gap-2" aria-label={ar ? "الصفحات" : "Pages"}>
          {page > 1 && <Link href={`/${locale}/creators/designs?page=${page - 1}`} className="btn btn-outline h-11">{ar ? "السابقة" : "Previous"}</Link>}
          <span className="px-3 text-sm text-mute">{page} / {pages}</span>
          {page < pages && <Link href={`/${locale}/creators/designs?page=${page + 1}`} className="btn btn-outline h-11">{ar ? "التالية" : "Next"}</Link>}
        </nav>
      )}
      <div className="flex flex-col items-start gap-3 rounded-[1.75rem] bg-ink p-6 text-paper md:flex-row md:items-center md:justify-between md:p-8">
        <p className="font-semibold">{ar ? "تصمم؟ افتح متجرك داخل TPAC واربح من كل قطعة." : "You design? Open your store inside TPAC and earn from every piece."}</p>
        <Link href={`/${locale}/creators`} className="btn btn-brand h-12">{ar ? "انضم كمبدع" : "Join as a creator"}</Link>
      </div>
    </div>
  );
}
